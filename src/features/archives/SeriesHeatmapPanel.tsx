'use client';

import { useMemo, useState } from 'react';
import { formatPublishedDate } from '@/lib/format';
import type { ArchiveItem } from '@/types/archive';

type SeriesChatMetricMode = 'peak' | 'avg';

type SeriesHeatmapPanelProps = {
  categoryLabel: string;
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

function extractEpisodeShortLabel(title: string, chronoIndex: number): string {
  const norm = title.normalize('NFKC');
  const hashMatch = norm.match(/#\s*(\d+)/);
  if (hashMatch) return `#${hashMatch[1]}`;
  const partMatch = norm.match(/part\s*(\d+)/i);
  if (partMatch) return `P${partMatch[1]}`;
  return `#${chronoIndex + 1}`;
}

function formatTotalHours(totalSeconds: number): string {
  if (totalSeconds <= 0) return '';
  const hours = totalSeconds / 3600;
  if (hours >= 10) return `${Math.round(hours)}h`;
  return `${hours.toFixed(1)}h`;
}

export default function SeriesHeatmapPanel({
  categoryLabel,
  archives,
  activeVideoId,
  onSelectArchive,
  onPlayClip,
}: SeriesHeatmapPanelProps) {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [metricMode, setMetricMode] = useState<SeriesChatMetricMode>('peak');
  const [hoveredVideoId, setHoveredVideoId] = useState<string | null>(null);

  // 古い順（ストーリー進行順：#1 → 最新回）に並べる
  const episodes = useMemo(() => {
    const sorted = [...archives].sort((a, b) => {
      const tA = new Date(a.publishedAt || a.collectedAt || a.updatedAt || 0).getTime();
      const tB = new Date(b.publishedAt || b.collectedAt || b.updatedAt || 0).getTime();
      return (Number.isFinite(tA) ? tA : 0) - (Number.isFinite(tB) ? tB : 0);
    });
    return sorted.map((ep, idx) => ({
      ...ep,
      shortLabel: extractEpisodeShortLabel(ep.title, idx),
      maxChat: ep.maxChatPerMin ?? 0,
      avgChat: ep.avgChatPerMin ?? 0,
    }));
  }, [archives]);

  const hasChatData = useMemo(
    () => episodes.some((ep) => ep.maxChat > 0),
    [episodes]
  );

  const stats = useMemo(() => {
    let totalDuration = 0;
    let maxChatOverall = 0;
    let maxAvgChatOverall = 0;
    let avgSum = 0;
    let avgCount = 0;

    for (const ep of episodes) {
      totalDuration += ep.duration ?? 0;
      if (ep.maxChat > maxChatOverall) maxChatOverall = ep.maxChat;
      if (ep.avgChat > maxAvgChatOverall) maxAvgChatOverall = ep.avgChat;
      if (ep.avgChat > 0) {
        avgSum += ep.avgChat;
        avgCount += 1;
      }
    }

    const seriesAvgChat =
      avgCount > 0 ? Math.round((avgSum / avgCount) * 10) / 10 : 0;

    const peakEpisode = episodes.reduce<(typeof episodes)[number] | null>(
      (best, cur) => {
        const curVal = metricMode === 'peak' ? cur.maxChat : cur.avgChat;
        if (curVal <= 0) return best;
        if (!best) return cur;
        const bestVal = metricMode === 'peak' ? best.maxChat : best.avgChat;
        if (curVal !== bestVal) return curVal > bestVal ? cur : best;
        return cur.maxChat > best.maxChat ? cur : best;
      },
      null
    );

    const yMax = Math.max(
      1,
      metricMode === 'peak' ? maxChatOverall : Math.ceil(maxAvgChatOverall)
    );

    // タイムスタンプ師の投稿数に左右されない純粋なチャット熱量ベースで TOP 3 を選出
    const topScenes = episodes
      .filter(
        (ep) => Boolean(ep.topHighlight?.label) && (ep.topHighlight?.chatPeak ?? 0) > 0
      )
      .map((ep) => ({
        episode: ep,
        highlight: ep.topHighlight!,
      }))
      .sort((a, b) => {
        if (metricMode === 'avg') {
          if (b.episode.avgChat !== a.episode.avgChat) {
            return b.episode.avgChat - a.episode.avgChat;
          }
          return b.highlight.chatPeak - a.highlight.chatPeak;
        }
        if (b.highlight.chatPeak !== a.highlight.chatPeak) {
          return b.highlight.chatPeak - a.highlight.chatPeak;
        }
        return b.highlight.chatSpike - a.highlight.chatSpike;
      })
      .slice(0, 3);

    return {
      totalDuration,
      maxChatOverall,
      seriesAvgChat,
      peakEpisode,
      yMax,
      topScenes,
    };
  }, [episodes, metricMode]);

  if (episodes.length < 2 || !hasChatData) return null;

  const focusedEpisode =
    (hoveredVideoId
      ? episodes.find((ep) => ep.videoId === hoveredVideoId)
      : null) ?? null;

  const totalHoursText = formatTotalHours(stats.totalDuration);
  const xLabelStep = episodes.length > 18 ? 4 : episodes.length > 10 ? 2 : 1;

  return (
    <section
      aria-label={`${categoryLabel} シリーズチャット熱量推移`}
      className="bg-nico-base border border-nico-navy/15 rounded-xl px-3.5 py-2.5 sm:px-4 sm:py-3 shadow-xs space-y-2.5"
    >
      {/* ヘッダー行（1行で省スペース） */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
          <h3 className="font-heading font-normal text-sm text-nico-navy flex items-center gap-1.5 shrink-0">
            <span className="nico-emoji" aria-hidden="true">
              📈
            </span>
            <span>シリーズ熱量推移</span>
          </h3>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-nico-navy/65 font-mono tabular-nums">
            <span>全{episodes.length}回</span>
            {totalHoursText && (
              <>
                <span aria-hidden="true">·</span>
                <span>計{totalHoursText}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="text-nico-teal font-bold">
              最高{stats.maxChatOverall}コメ/分
            </span>
            {stats.seriesAvgChat > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>平均{stats.seriesAvgChat}コメ/分</span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* 2択切り替え（瞬間最大風速 / 平均チャット熱量） */}
          <div
            role="group"
            aria-label="チャット熱量の見方"
            className="inline-flex items-center rounded-lg bg-nico-main/70 border border-nico-navy/15 p-0.5 text-[11px] font-bold"
          >
            <button
              type="button"
              onClick={() => setMetricMode('peak')}
              className={`px-2 py-0.5 rounded-md transition-colors inline-flex items-center gap-1 cursor-pointer ${
                metricMode === 'peak'
                  ? 'bg-nico-sub text-nico-navy shadow-2xs'
                  : 'text-nico-navy/65 hover:text-nico-navy'
              }`}
            >
              <span className="nico-emoji" aria-hidden="true">
                🔥
              </span>
              <span>瞬間風速</span>
            </button>
            <button
              type="button"
              onClick={() => setMetricMode('avg')}
              className={`px-2 py-0.5 rounded-md transition-colors inline-flex items-center gap-1 cursor-pointer ${
                metricMode === 'avg'
                  ? 'bg-nico-sub text-nico-navy shadow-2xs'
                  : 'text-nico-navy/65 hover:text-nico-navy'
              }`}
            >
              <span className="nico-emoji" aria-hidden="true">
                💬
              </span>
              <span>平均熱量</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIsCollapsed((prev) => !prev)}
            aria-expanded={!isCollapsed}
            className="text-[11px] font-bold text-nico-navy/70 hover:text-nico-navy px-2 py-1 rounded-lg border border-nico-navy/15 bg-nico-main/40 hover:bg-nico-main/70 transition-colors cursor-pointer"
          >
            {isCollapsed ? '▼ 開く' : '▲ たたむ'}
          </button>
        </div>
      </div>

      {!isCollapsed && (
        <div className="space-y-2.5">
          {/* 1行プレビューバー */}
          <div className="min-h-[24px] px-2.5 py-1 rounded-lg bg-nico-main/45 border border-nico-navy/10 text-[11px] flex items-center justify-between gap-2">
            {focusedEpisode ? (
              <>
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-mono font-bold text-nico-navy shrink-0">
                    {focusedEpisode.shortLabel}
                  </span>
                  <span className="text-[10px] font-mono text-nico-navy/55 shrink-0 hidden sm:inline">
                    ({formatPublishedDate(focusedEpisode.publishedAt || focusedEpisode.updatedAt)})
                  </span>
                  <span className="truncate text-nico-navy/85">
                    {focusedEpisode.maxChat > 0
                      ? focusedEpisode.topHighlight?.label || focusedEpisode.title
                      : `${focusedEpisode.title}（チャットデータなし）`}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                  {focusedEpisode.maxChat > 0 ? (
                    <>
                      <span className="text-nico-teal font-bold">
                        最高{focusedEpisode.maxChat}件/分
                      </span>
                      <span className="text-nico-navy/65 hidden sm:inline">
                        平均{focusedEpisode.avgChat}
                      </span>
                    </>
                  ) : (
                    <span className="text-nico-navy/45">集計対象外</span>
                  )}
                  <span className="text-nico-navy/60 hidden sm:inline font-sans">
                    クリックで解析 →
                  </span>
                </div>
              </>
            ) : stats.peakEpisode ? (
              <>
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="nico-emoji shrink-0" aria-hidden="true">
                    👑
                  </span>
                  <span className="font-bold text-nico-navy shrink-0">
                    {metricMode === 'peak'
                      ? `最高風速 ${stats.peakEpisode.shortLabel}（${stats.peakEpisode.maxChat}件/分）`
                      : `平均熱量1位 ${stats.peakEpisode.shortLabel}（平均${stats.peakEpisode.avgChat}件/分）`}
                  </span>
                  <span className="truncate text-nico-navy/70">
                    {stats.peakEpisode.topHighlight?.label || stats.peakEpisode.title}
                  </span>
                </div>
                <span className="text-[10px] text-nico-navy/55 shrink-0 hidden sm:inline">
                  棒をクリックで各回の解析へ
                </span>
              </>
            ) : null}
          </div>

          {/* 省スペース棒グラフ（#1 → 最新回のストーリー順・純粋なチャット熱量） */}
          <div className="flex items-stretch gap-1.5">
            <div className="flex flex-col justify-between text-[9px] font-mono tabular-nums text-nico-navy/50 py-1 select-none shrink-0 text-right w-9">
              <span>{stats.yMax}</span>
              <span>{Math.round(stats.yMax / 2)}</span>
              <span>0</span>
            </div>

            <div className="flex-1 min-w-0">
              <div
                className="relative h-20 sm:h-24 bg-nico-main/30 border border-nico-navy/15 rounded-lg px-1.5 pt-4 pb-0.5 flex items-end gap-[3px] sm:gap-1"
                onMouseLeave={() => setHoveredVideoId(null)}
              >
                {/* 50% ガイドライン */}
                <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-nico-navy/10 pointer-events-none" />

                {episodes.map((ep) => {
                  const hasEpChat = ep.maxChat > 0;
                  const val = metricMode === 'peak' ? ep.maxChat : ep.avgChat;
                  const heightPercent = hasEpChat
                    ? Math.max(8, Math.round((val / stats.yMax) * 100))
                    : 10;
                  const isPeak = stats.peakEpisode?.videoId === ep.videoId && hasEpChat;
                  const isSelected = activeVideoId === ep.videoId;
                  const isHovered = hoveredVideoId === ep.videoId;

                  const barColorClass = !hasEpChat
                    ? 'bg-nico-navy/15 border border-dashed border-nico-navy/30'
                    : isPeak
                    ? 'bg-nico-teal ring-2 ring-nico-sub'
                    : 'bg-nico-teal/75 hover:bg-nico-teal';

                  return (
                    <button
                      key={ep.videoId}
                      type="button"
                      onMouseEnter={() => setHoveredVideoId(ep.videoId)}
                      onFocus={() => setHoveredVideoId(ep.videoId)}
                      onClick={() => onSelectArchive(ep.videoId)}
                      title={
                        hasEpChat
                          ? `${ep.shortLabel}: ${ep.title}（最高${ep.maxChat}件/分・平均${ep.avgChat}件/分）`
                          : `${ep.shortLabel}: ${ep.title}（チャットデータなし）`
                      }
                      className="relative flex-1 h-full flex flex-col justify-end items-center group cursor-pointer focus:outline-none min-w-[6px]"
                    >
                      {isPeak && (
                        <span
                          className="nico-emoji absolute -top-3.5 text-[10px] leading-none pointer-events-none select-none"
                          aria-hidden="true"
                        >
                          👑
                        </span>
                      )}
                      <div
                        style={{ height: `${heightPercent}%` }}
                        className={`w-full max-w-[26px] rounded-t-sm transition-all ${barColorClass} ${
                          isSelected
                            ? 'outline-2 outline-offset-1 outline-nico-navy'
                            : isHovered
                            ? 'brightness-105'
                            : ''
                        }`}
                      />
                    </button>
                  );
                })}
              </div>

              {/* X軸ラベル（各棒の中心に揃えて配置。多本数時のみ端をはみ出し防止） */}
              <div className="flex items-center gap-[3px] sm:gap-1 px-1.5 mt-1 h-3.5 select-none overflow-visible">
                {episodes.map((ep, idx) => {
                  const isFirst = idx === 0;
                  const isLast = idx === episodes.length - 1;
                  const tooCloseToLast =
                    !isLast && episodes.length - 1 - idx < Math.max(1, Math.floor(xLabelStep / 2));
                  const showLabel =
                    isFirst || isLast || (!tooCloseToLast && idx % xLabelStep === 0);
                  const isDense = episodes.length > 14;
                  return (
                    <div
                      key={`x_${ep.videoId}`}
                      className="relative flex-1 min-w-[6px] h-full"
                    >
                      {showLabel && (
                        <span
                          className={`absolute top-0 text-[9px] font-mono tabular-nums text-nico-navy/55 whitespace-nowrap leading-none ${
                            isDense && isFirst
                              ? 'left-0'
                              : isDense && isLast
                              ? 'right-0'
                              : 'left-1/2 -translate-x-1/2'
                          }`}
                        >
                          {ep.shortLabel}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* チャット熱量ベース 最高潮シーン TOP 3（コンパクト1段横並び・即再生） */}
          {stats.topScenes.length > 0 && (
            <div className="pt-1 border-t border-nico-navy/10">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                {stats.topScenes.map(({ episode, highlight }, rankIdx) => (
                  <button
                    key={`top_${episode.videoId}_${highlight.seconds}`}
                    type="button"
                    onClick={() =>
                      onPlayClip({
                        videoId: episode.videoId,
                        videoTitle: episode.title,
                        time: highlight.time,
                        seconds: highlight.seconds,
                        label: highlight.label,
                      })
                    }
                    className="group flex items-center justify-between gap-2 text-left px-2.5 py-1.5 rounded-lg bg-nico-main/45 hover:bg-nico-sub/25 border border-nico-navy/15 hover:border-nico-navy/30 transition-colors cursor-pointer min-w-0"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-[10px] font-mono tabular-nums">
                        <span className="px-1.5 py-0.5 rounded-full bg-nico-sub text-nico-navy font-extrabold leading-tight shrink-0">
                          {rankIdx + 1}位
                        </span>
                        <span className="font-bold text-nico-navy/80 shrink-0">
                          {episode.shortLabel}
                        </span>
                        <span className="text-nico-navy/55 shrink-0">
                          {highlight.time}
                        </span>
                        <span className="text-nico-teal font-bold truncate">
                          {metricMode === 'avg'
                            ? `平均${episode.avgChat}件/分`
                            : `${highlight.chatPeak}件/分`}
                        </span>
                      </div>
                      <p className="text-xs font-bold text-nico-navy truncate mt-0.5">
                        {highlight.label}
                      </p>
                    </div>
                    <span
                      className="text-xs font-bold text-nico-navy/55 group-hover:text-nico-navy shrink-0"
                      aria-hidden="true"
                    >
                      ▶
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
