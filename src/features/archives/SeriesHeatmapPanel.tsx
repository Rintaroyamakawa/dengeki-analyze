'use client';

import { useMemo, useState } from 'react';
import { formatPublishedDate } from '@/lib/format';
import type { ArchiveItem } from '@/types/archive';

type SeriesMetricMode = 'chat' | 'timestamps';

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
  const [userMetricChoice, setUserMetricChoice] = useState<SeriesMetricMode | null>(null);
  const [hoveredVideoId, setHoveredVideoId] = useState<string | null>(null);

  // 古い順（ストーリー進行順：#1 → 最終回）に並べる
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
      tsCount: ep.timestampCount ?? 0,
    }));
  }, [archives]);

  const hasChatData = useMemo(
    () => episodes.some((ep) => ep.maxChat > 0),
    [episodes]
  );

  const metricMode: SeriesMetricMode = !hasChatData
    ? 'timestamps'
    : userMetricChoice ?? 'chat';

  const stats = useMemo(() => {
    let totalDuration = 0;
    let totalTimestamps = 0;
    let maxChatOverall = 0;
    let maxTsOverall = 0;

    for (const ep of episodes) {
      totalDuration += ep.duration ?? 0;
      totalTimestamps += ep.tsCount;
      if (ep.maxChat > maxChatOverall) maxChatOverall = ep.maxChat;
      if (ep.tsCount > maxTsOverall) maxTsOverall = ep.tsCount;
    }

    const peakEpisode = episodes.reduce<(typeof episodes)[number] | null>(
      (best, cur) => {
        if (!best) return cur;
        const curVal = metricMode === 'chat' ? cur.maxChat : cur.tsCount;
        const bestVal = metricMode === 'chat' ? best.maxChat : best.tsCount;
        if (curVal !== bestVal) return curVal > bestVal ? cur : best;
        return cur.tsCount > best.tsCount ? cur : best;
      },
      null
    );

    const yMax = Math.max(
      1,
      metricMode === 'chat' ? maxChatOverall : maxTsOverall
    );

    // シリーズ全回から最も盛り上がった場面 TOP 3（各回最大1件で多様性を確保）
    const topScenes = episodes
      .filter((ep) => Boolean(ep.topHighlight?.label))
      .map((ep) => ({
        episode: ep,
        highlight: ep.topHighlight!,
      }))
      .sort((a, b) => {
        if (metricMode === 'chat') {
          if (b.highlight.chatPeak !== a.highlight.chatPeak) {
            return b.highlight.chatPeak - a.highlight.chatPeak;
          }
          if (b.highlight.chatSpike !== a.highlight.chatSpike) {
            return b.highlight.chatSpike - a.highlight.chatSpike;
          }
          return b.highlight.count - a.highlight.count;
        }
        if (b.highlight.count !== a.highlight.count) {
          return b.highlight.count - a.highlight.count;
        }
        if (b.episode.tsCount !== a.episode.tsCount) {
          return b.episode.tsCount - a.episode.tsCount;
        }
        return b.highlight.chatPeak - a.highlight.chatPeak;
      })
      .slice(0, 3);

    return {
      totalDuration,
      totalTimestamps,
      maxChatOverall,
      peakEpisode,
      yMax,
      topScenes,
    };
  }, [episodes, metricMode]);

  if (episodes.length < 2) return null;

  const focusedEpisode =
    (hoveredVideoId
      ? episodes.find((ep) => ep.videoId === hoveredVideoId)
      : null) ?? null;

  const totalHoursText = formatTotalHours(stats.totalDuration);
  const xLabelStep = episodes.length > 18 ? 3 : episodes.length > 11 ? 2 : 1;

  return (
    <section
      aria-label={`${categoryLabel} シリーズ熱量推移`}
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
            <span>見どころ{stats.totalTimestamps.toLocaleString()}件</span>
            {stats.maxChatOverall > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-nico-teal font-bold">
                  最高{stats.maxChatOverall}コメ/分
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* 2択切り替え（チャット熱量 / 見どころ数） */}
          <div
            role="group"
            aria-label="表示指標の切り替え"
            className="inline-flex items-center rounded-lg bg-nico-main/70 border border-nico-navy/15 p-0.5 text-[11px] font-bold"
          >
            <button
              type="button"
              onClick={() => setUserMetricChoice('chat')}
              disabled={!hasChatData}
              className={`px-2 py-0.5 rounded-md transition-colors inline-flex items-center gap-1 ${
                !hasChatData
                  ? 'text-nico-navy/35 cursor-not-allowed'
                  : metricMode === 'chat'
                  ? 'bg-nico-sub text-nico-navy shadow-2xs cursor-pointer'
                  : 'text-nico-navy/65 hover:text-nico-navy cursor-pointer'
              }`}
            >
              <span className="nico-emoji" aria-hidden="true">
                🔥
              </span>
              <span>チャット熱量</span>
            </button>
            <button
              type="button"
              onClick={() => setUserMetricChoice('timestamps')}
              className={`px-2 py-0.5 rounded-md transition-colors inline-flex items-center gap-1 cursor-pointer ${
                metricMode === 'timestamps'
                  ? 'bg-nico-sub text-nico-navy shadow-2xs'
                  : 'text-nico-navy/65 hover:text-nico-navy'
              }`}
            >
              <span className="nico-emoji" aria-hidden="true">
                📌
              </span>
              <span>見どころ数</span>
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
                    {focusedEpisode.topHighlight?.label || focusedEpisode.title}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                  {focusedEpisode.maxChat > 0 && (
                    <span className="text-nico-teal font-bold">
                      {focusedEpisode.maxChat}コメ/分
                    </span>
                  )}
                  <span className="text-nico-navy/70">
                    {focusedEpisode.tsCount}件
                  </span>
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
                    最高潮 {stats.peakEpisode.shortLabel}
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

          {/* 省スペース棒グラフ（#1 → 最新回のストーリー順） */}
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
                  const val = metricMode === 'chat' ? ep.maxChat : ep.tsCount;
                  const heightPercent =
                    val > 0 ? Math.max(8, Math.round((val / stats.yMax) * 100)) : 2;
                  const isPeak = stats.peakEpisode?.videoId === ep.videoId && val > 0;
                  const isSelected = activeVideoId === ep.videoId;
                  const isHovered = hoveredVideoId === ep.videoId;

                  const barColorClass =
                    metricMode === 'chat'
                      ? isPeak
                        ? 'bg-nico-teal ring-2 ring-nico-sub'
                        : 'bg-nico-teal/75 hover:bg-nico-teal'
                      : isPeak
                      ? 'bg-nico-coral ring-2 ring-nico-sub'
                      : 'bg-nico-coral/75 hover:bg-nico-coral';

                  return (
                    <button
                      key={ep.videoId}
                      type="button"
                      onMouseEnter={() => setHoveredVideoId(ep.videoId)}
                      onFocus={() => setHoveredVideoId(ep.videoId)}
                      onClick={() => onSelectArchive(ep.videoId)}
                      title={`${ep.shortLabel}: ${ep.title}（見どころ${ep.tsCount}件${ep.maxChat > 0 ? ` / 最高${ep.maxChat}コメ/分` : ''}）`}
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

              {/* X軸ラベル（間引き表示で重なり防止） */}
              <div className="flex items-center gap-[3px] sm:gap-1 px-1.5 mt-1 select-none">
                {episodes.map((ep, idx) => {
                  const showLabel =
                    idx === 0 ||
                    idx === episodes.length - 1 ||
                    idx % xLabelStep === 0;
                  return (
                    <div
                      key={`x_${ep.videoId}`}
                      className="flex-1 min-w-[6px] text-center text-[9px] font-mono tabular-nums text-nico-navy/55 truncate"
                    >
                      {showLabel ? ep.shortLabel : ''}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* シリーズ最高潮シーン TOP 3（コンパクト1段横並び・即再生） */}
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
                        <span className="px-1.5 py-0.2 rounded-full bg-nico-sub text-nico-navy font-extrabold leading-tight shrink-0">
                          {rankIdx + 1}位
                        </span>
                        <span className="font-bold text-nico-navy/80 shrink-0">
                          {episode.shortLabel}
                        </span>
                        <span className="text-nico-navy/55 shrink-0">
                          {highlight.time}
                        </span>
                        {metricMode === 'chat' && highlight.chatPeak > 0 ? (
                          <span className="text-nico-teal font-bold truncate">
                            {highlight.chatPeak}コメ/分
                          </span>
                        ) : highlight.count >= 2 ? (
                          <span className="text-nico-teal font-bold shrink-0">
                            {highlight.count}人
                          </span>
                        ) : null}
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
