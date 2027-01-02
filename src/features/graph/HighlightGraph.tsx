'use client';

import { useState, useMemo } from 'react';
import BookmarkButton from '@/components/BookmarkButton';
import MascotLoader from '@/components/MascotLoader';
import {
  formatDurationAxisLabel,
  formatPublishedDate,
  formatSecondsToTimestamp,
} from '@/lib/format';
import { isExcludedHighlightLabel } from '@/lib/highlightFilter';
import {
  MOOD_PRESETS,
  encodeMoodBitmask,
  matchesMoodPreset,
  type MoodPresetId,
} from '@/lib/moodPresets';
import type { ArchiveDetail, TimestampItem } from '@/types/archive';

type AllTsBar = {
  index: number;
  seconds: number;
  xCenterPercent: number;
  hitStartPercent: number;
  hitEndPercent: number;
  overlapCount: number;
  tsNormalized: number;
  chatPerMinAtScene: number;
  chatNormalizedNear: number;
  isHighlight: boolean;
  targetSeconds: number;
  targetLabel: string;
  displayTime: string;
  moodMask?: number;
};

type WavePoint = {
  index: number;
  midSec: number;
  timeLabel: string;
  displayTime: string;
  targetSeconds: number;
  targetLabel: string;
  tsCount: number;
  rawTsOverlapCount: number;
  chatPerMin: number;
  xPercent: number;
  tsNormalized: number;
  chatNormalized: number;
  isHighlight: boolean;
};

type HoverPreview = {
  displayTime: string;
  targetLabel: string;
  targetSeconds: number;
  overlapCount: number;
  chatPerMinAtScene: number;
  isHighlight: boolean;
  barIndex: number;
};

type HighlightGraphProps = {
  data: ArchiveDetail | null;
  analyzing: boolean;
  error: string;
  activeArchiveTitle: string;
  fallbackPublishedAt?: string | null;
  showTsLine: boolean;
  showChatLine: boolean;
  onToggleTsLine: () => void;
  onToggleChatLine: () => void;
  onClose: () => void;
  onPlayTimestamp: (item: TimestampItem) => void;
  onPlayDigest?: (detail: ArchiveDetail) => void;
  bookmarkedIdSet?: Set<string>;
  onToggleBookmark?: (item: TimestampItem) => void;
  liveCommentNotice?: {
    status: 'idle' | 'checking' | 'updated' | 'up_to_date';
    addedCount: number;
  } | null;
};

export default function HighlightGraph({
  data,
  analyzing,
  error,
  activeArchiveTitle,
  fallbackPublishedAt,
  showTsLine,
  showChatLine,
  onToggleTsLine,
  onToggleChatLine,
  onClose,
  onPlayTimestamp,
  onPlayDigest,
  bookmarkedIdSet,
  onToggleBookmark,
  liveCommentNotice,
}: HighlightGraphProps) {
  const [hoverState, setHoverState] = useState<{
    videoId: string;
    preview: HoverPreview;
  } | null>(null);
  const [moodFilterState, setMoodFilterState] = useState<{
    videoId: string;
    moodId: MoodPresetId | null;
  } | null>(null);
  const [showGraphGuide, setShowGraphGuide] = useState(false);
  const activeVideoId = data?.videoId ?? '';
  const activeMoodFilter =
    moodFilterState && moodFilterState.videoId === activeVideoId
      ? moodFilterState.moodId
      : null;
  const setActiveMoodFilter = (moodId: MoodPresetId | null) => {
    setMoodFilterState({ videoId: activeVideoId, moodId });
  };
  const hoverPreview =
    hoverState && hoverState.videoId === activeVideoId ? hoverState.preview : null;
  const setHoverPreview = (
    updater:
      | HoverPreview
      | null
      | ((prev: HoverPreview | null) => HoverPreview | null)
  ) => {
    setHoverState((prev) => {
      const current = prev && prev.videoId === activeVideoId ? prev.preview : null;
      const next = typeof updater === 'function' ? updater(current) : updater;
      return next ? { videoId: activeVideoId, preview: next } : null;
    });
  };

  const {
    wavePoints,
    allTsBars,
    fallbackHitZones,
    highlightBars,
    chatAreaPath,
    chatLinePath,
    effectiveDurationSeconds,
    hasChatData,
    maxOverlapCount,
    multiOverlapCount,
    maxChatPerMin,
    totalChatCount,
  } = useMemo(() => {
    const timestamps = data?.timestamps ?? [];
    const rawHeatmap = data?.heatmapData ?? [];

    const maxTsSec =
      timestamps.length > 0
        ? Math.max(...timestamps.map((t) => Math.max(0, t.seconds || 0)))
        : 0;
    const lastHeatmapSec =
      rawHeatmap.length > 0
        ? Math.max(...rawHeatmap.map((h) => Math.max(0, h.minute) * 60))
        : 0;
    const totalSec = Math.max(
      60,
      data?.duration && data.duration > 0 ? data.duration : 0,
      maxTsSec,
      lastHeatmapSec
    );

    const anyChat = rawHeatmap.some((h) => (h.count || 0) > 0);

    const chatByMinute = new Map<number, number>();
    let chatTotal = 0;
    rawHeatmap.forEach((hm) => {
      const m = Math.max(0, Math.floor(hm.minute || 0));
      const c = Math.max(0, hm.count || 0);
      chatByMinute.set(m, (chatByMinute.get(m) ?? 0) + c);
      chatTotal += c;
    });

    const totalMinutes = Math.max(1, Math.ceil(totalSec / 60));
    const minuteStep = anyChat
      ? Math.max(1, Math.ceil(totalMinutes / 300))
      : Math.max(1, Math.round(totalSec / 600 / 60));
    const stepSec = minuteStep * 60;
    const pointCount = Math.max(2, Math.ceil(totalSec / stepSec) + 1);

    const rawScores = Array.from({ length: pointCount }, (_, idx) => {
      const startSec = idx * stepSec;
      const endSec = Math.min(totalSec, (idx + 1) * stepSec);
      const midSec = Math.min(totalSec, startSec + Math.floor(stepSec / 2));
      const timeLabel = formatSecondsToTimestamp(startSec);

      const startMin = Math.floor(startSec / 60);
      const endMinExclusive = Math.max(startMin + 1, Math.ceil(endSec / 60));
      let peakInStep = 0;
      for (let m = startMin; m < endMinExclusive; m++) {
        const c = chatByMinute.get(m) ?? 0;
        if (c > peakInStep) peakInStep = c;
      }

      return {
        index: idx,
        midSec,
        timeLabel,
        chatPerMin: peakInStep,
      };
    });

    const maxChatPeak = Math.max(1, ...rawScores.map((p) => p.chatPerMin));
    const avgChat =
      rawScores.reduce((acc, p) => acc + p.chatPerMin, 0) /
      Math.max(1, rawScores.length);
    const chatHighlightThreshold = Math.max(avgChat * 1.8, maxChatPeak * 0.75);

    const points: WavePoint[] = rawScores.map((pt) => {
      const xPercent = Math.min(100, Math.max(0, ((pt.index * stepSec) / totalSec) * 100));
      const chatNormalized =
        pt.chatPerMin <= 0 ? 0 : Math.min(1, pt.chatPerMin / maxChatPeak);
      const isChatPeak =
        anyChat && pt.chatPerMin > 0 && pt.chatPerMin >= chatHighlightThreshold;

      return {
        ...pt,
        displayTime: pt.timeLabel,
        targetSeconds: pt.midSec,
        targetLabel: `${pt.timeLabel} 付近の配信シーン`,
        tsCount: 0,
        rawTsOverlapCount: 0,
        xPercent,
        tsNormalized: 0,
        chatNormalized,
        isHighlight: isChatPeak,
      };
    });

    const linePath = points
      .map((pt, idx) => {
        const x = (pt.xPercent / 100) * 1000;
        const y = 96 - pt.chatNormalized * 92;
        return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
    const areaPath = linePath ? `${linePath} L 1000 96 L 0 96 Z` : '';

    const sortedItems = [...timestamps].sort((a, b) => a.seconds - b.seconds);
    const maxCount = Math.max(1, ...sortedItems.map((t) => Math.max(1, t.count || 1)));
    const multiItems = sortedItems.filter((t) => (t.count || 1) >= 2);
    const excludedBoundarySeconds = sortedItems
      .filter((t) => isExcludedHighlightLabel(t.label || ''))
      .map((t) => Math.max(0, t.seconds || 0));

    const draftBars = sortedItems.map((ts, idx) => {
      const safeSec = Math.max(0, ts.seconds || 0);
      const count = Math.max(1, ts.count || 1);
      const targetLabel = ts.label || `${ts.time} のタイムスタンプ`;
      const isExcluded = isExcludedHighlightLabel(ts.label || '');
      const moodMask = Array.isArray(ts.moods)
        ? encodeMoodBitmask(ts.moods)
        : undefined;
      const xCenterPercent = Math.min(99.6, Math.max(0.4, (safeSec / totalSec) * 100));

      const prevCenter =
        idx > 0
          ? Math.min(99.6, Math.max(0.4, (sortedItems[idx - 1].seconds / totalSec) * 100))
          : 0;
      const nextCenter =
        idx < sortedItems.length - 1
          ? Math.min(99.6, Math.max(0.4, (sortedItems[idx + 1].seconds / totalSec) * 100))
          : 100;

      const hitStartPercent = idx === 0 ? 0 : (prevCenter + xCenterPercent) / 2;
      const hitEndPercent =
        idx === sortedItems.length - 1 ? 100 : (xCenterPercent + nextCenter) / 2;

      const tsNormalized =
        maxCount === 1
          ? 0.36
          : count === 1
          ? 0.24
          : Math.max(0.42, Math.min(1, count / maxCount));

      // その時刻ちょうど（該当1分間）の実測チャット数
      const exactMinute = Math.floor(safeSec / 60);
      const chatPerMinAtScene = chatByMinute.get(exactMinute) ?? 0;

      let highlightChatNearPerMin = 0;
      for (const p of points) {
        const dist = Math.abs(p.midSec - safeSec);
        if (dist <= 90 && p.chatPerMin > highlightChatNearPerMin) {
          const isNearExcludedBoundary = excludedBoundarySeconds.some(
            (es) => Math.abs(p.midSec - es) <= 60
          );
          if (!isNearExcludedBoundary) {
            highlightChatNearPerMin = p.chatPerMin;
          }
        }
      }
      const chatNormalizedNear =
        chatPerMinAtScene <= 0
          ? 0
          : Math.min(1, chatPerMinAtScene / maxChatPeak);

      return {
        index: idx,
        seconds: safeSec,
        xCenterPercent,
        hitStartPercent,
        hitEndPercent,
        overlapCount: count,
        tsNormalized,
        chatPerMinAtScene,
        highlightChatNearPerMin,
        chatNormalizedNear,
        isExcluded,
        targetSeconds: safeSec,
        targetLabel,
        displayTime: ts.time || formatSecondsToTimestamp(safeSec),
        moodMask,
      };
    });

    const eligibleBars = draftBars.filter((b) => !b.isExcluded);
    const eligibleMaxCount = Math.max(
      1,
      ...eligibleBars.map((b) => b.overlapCount)
    );
    const eligibleMulti = eligibleBars.filter((b) => b.overlapCount >= 2);
    const eligibleAvgMulti =
      eligibleMulti.length > 0
        ? eligibleMulti.reduce((acc, b) => acc + b.overlapCount, 0) /
          eligibleMulti.length
        : 2;
    const overlapHighlightThreshold = Math.max(
      2,
      eligibleAvgMulti * 1.25,
      eligibleMaxCount * 0.72
    );
    const eligibleMaxChat = Math.max(
      1,
      ...eligibleBars.map((b) => b.highlightChatNearPerMin)
    );
    const eligibleChatThreshold = Math.max(avgChat * 1.35, eligibleMaxChat * 0.75);

    const builtAllBars: AllTsBar[] = draftBars.map((bar) => {
      const isTsPeak =
        !bar.isExcluded &&
        bar.overlapCount >= 2 &&
        bar.overlapCount >= overlapHighlightThreshold;
      const isChatPeakNear =
        !bar.isExcluded &&
        anyChat &&
        bar.highlightChatNearPerMin > 0 &&
        bar.highlightChatNearPerMin >= eligibleChatThreshold;

      return {
        index: bar.index,
        seconds: bar.seconds,
        xCenterPercent: bar.xCenterPercent,
        hitStartPercent: bar.hitStartPercent,
        hitEndPercent: bar.hitEndPercent,
        overlapCount: bar.overlapCount,
        tsNormalized: bar.tsNormalized,
        chatPerMinAtScene: bar.chatPerMinAtScene,
        chatNormalizedNear: bar.chatNormalizedNear,
        isHighlight: isTsPeak || isChatPeakNear,
        targetSeconds: bar.targetSeconds,
        targetLabel: bar.targetLabel,
        displayTime: bar.displayTime,
        moodMask: bar.moodMask,
      };
    });

    const highlightScoreMap = new Map(
      draftBars.map((b) => [b.index, b.highlightChatNearPerMin])
    );
    const candidates = builtAllBars
      .filter((b) => b.isHighlight)
      .sort(
        (a, b) =>
          (highlightScoreMap.get(b.index) ?? 0) -
            (highlightScoreMap.get(a.index) ?? 0) ||
          b.overlapCount - a.overlapCount
      );
    const pickedHighlights: AllTsBar[] = [];
    for (const c of candidates) {
      if (pickedHighlights.every((x) => Math.abs(x.seconds - c.seconds) >= 1800)) {
        pickedHighlights.push(c);
      }
      if (pickedHighlights.length >= 2) break;
    }

    const fallbackZones: AllTsBar[] =
      builtAllBars.length > 0
        ? []
        : Array.from({ length: Math.max(1, Math.ceil(totalSec / 600)) }, (_, idx) => {
            const startSec = idx * 600;
            const endSec = Math.min(totalSec, (idx + 1) * 600);
            const midMinute = Math.floor((startSec + endSec) / 2 / 60);
            return {
              index: idx,
              seconds: startSec,
              xCenterPercent: ((startSec + endSec) / 2 / totalSec) * 100,
              hitStartPercent: (startSec / totalSec) * 100,
              hitEndPercent: (endSec / totalSec) * 100,
              overlapCount: 0,
              tsNormalized: 0,
              chatPerMinAtScene: chatByMinute.get(midMinute) ?? 0,
              chatNormalizedNear: 0,
              isHighlight: false,
              targetSeconds: startSec,
              targetLabel: `${formatSecondsToTimestamp(startSec)} 付近の配信シーン`,
              displayTime: formatSecondsToTimestamp(startSec),
            };
          });

    return {
      wavePoints: points,
      allTsBars: builtAllBars,
      fallbackHitZones: fallbackZones,
      highlightBars: pickedHighlights,
      chatAreaPath: areaPath,
      chatLinePath: linePath,
      effectiveDurationSeconds: totalSec,
      hasChatData: anyChat,
      maxOverlapCount: maxCount,
      multiOverlapCount: multiItems.length,
      maxChatPerMin: maxChatPeak,
      totalChatCount: chatTotal,
    };
  }, [data]);

  const archiveMoodCounts = useMemo(() => {
    const timestamps = data?.timestamps ?? [];
    const counts = new Map<MoodPresetId, number>();
    for (const preset of MOOD_PRESETS) {
      let c = 0;
      for (const ts of timestamps) {
        const mask = Array.isArray(ts.moods)
          ? encodeMoodBitmask(ts.moods)
          : undefined;
        if (matchesMoodPreset(preset.id, ts.label || '', mask)) {
          c += 1;
        }
      }
      if (c > 0) counts.set(preset.id, c);
    }
    return counts;
  }, [data?.timestamps]);

  const filteredTimestamps = useMemo(() => {
    const timestamps = data?.timestamps ?? [];
    if (!activeMoodFilter) return timestamps;
    return timestamps.filter((ts) => {
      const mask = Array.isArray(ts.moods)
        ? encodeMoodBitmask(ts.moods)
        : undefined;
      return matchesMoodPreset(activeMoodFilter, ts.label || '', mask);
    });
  }, [data?.timestamps, activeMoodFilter]);

  if (!data && !analyzing && !error) return null;

  const interactiveBars = allTsBars.length > 0 ? allTsBars : fallbackHitZones;
  const topHighlightBar = highlightBars[0] ?? allTsBars[0] ?? null;
  const topHighlightItem: TimestampItem | null =
    topHighlightBar && data
      ? {
          time: topHighlightBar.displayTime,
          seconds: topHighlightBar.targetSeconds,
          label: topHighlightBar.targetLabel,
          source: '注目見どころ',
          authors: [],
          count: Math.max(1, topHighlightBar.overlapCount),
        }
      : null;
  const tsYAxisMax = Math.max(2, maxOverlapCount);
  const hourGridMarks: Array<{ hour: number; leftPercent: number }> = [];
  if (effectiveDurationSeconds >= 3600) {
    const totalHours = Math.floor(effectiveDurationSeconds / 3600);
    for (let h = 1; h <= totalHours; h += 1) {
      const leftPercent = ((h * 3600) / effectiveDurationSeconds) * 100;
      if (leftPercent > 4 && leftPercent < 95) {
        hourGridMarks.push({ hour: h, leftPercent });
      }
    }
  }
  const barWidth =
    allTsBars.length > 180 ? 2.6 : allTsBars.length > 80 ? 3.4 : 4.6;
  // スマホ画面（md未満）ではタイムスタンプ棒が細すぎてタップしづらいため、横スクロール可能な拡大キャンバス幅を確保
  const mobileGraphMinWidthPx =
    allTsBars.length >= 20 || effectiveDurationSeconds >= 7200
      ? Math.min(1800, Math.max(540, allTsBars.length * 16))
      : 0;

  const rawPublishedAt = data?.publishedAt ?? fallbackPublishedAt;
  const formattedDate = formatPublishedDate(rawPublishedAt);
  const effectiveDuration = data
    ? Math.max(
        data.duration || 0,
        data.timestamps.reduce((acc, t) => Math.max(acc, t.seconds || 0), 0),
        data.heatmapData && data.heatmapData.length > 0
          ? data.heatmapData.reduce((acc, h) => Math.max(acc, (h.minute || 0) * 60), 0)
          : 0
      )
    : 0;
  const hours = Math.floor(effectiveDuration / 3600);
  const mins = Math.floor((effectiveDuration % 3600) / 60);

  return (
    <section className="nico-panel bg-nico-base border border-nico-navy/15 rounded-xl p-4 sm:p-5 shadow-xs">
      {error && (
        <div className="bg-nico-teal/12 border border-nico-teal/35 text-nico-navy p-3 rounded-lg text-sm font-bold flex items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo/empty-mascot.png"
            alt=""
            aria-hidden="true"
            className="nico-emoji w-10 h-10 object-contain shrink-0 select-none pointer-events-none"
          />
          <span>{error}</span>
        </div>
      )}

      {analyzing && (
        <MascotLoader
          label="コメントとチャット欄から見どころを集計中..."
          className="py-7"
        />
      )}

      {(data || analyzing) && (
        <div className="space-y-4 sm:space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-start sm:items-center gap-2.5 sm:gap-3 min-w-0">
              {data?.videoId && (
                <div className="w-20 sm:w-24 aspect-video rounded-lg overflow-hidden border border-nico-navy/15 bg-nico-navy/10 shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`https://i.ytimg.com/vi/${data.videoId}/mqdefault.jpg`}
                    alt={data.title || activeArchiveTitle || ''}
                    width={128}
                    height={72}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
              <div className="min-w-0">
                <h3 className="font-bold text-base sm:text-lg text-nico-navy leading-snug">
                  {data?.title ||
                    activeArchiveTitle ||
                    (analyzing ? '配信情報を読み込み中...' : 'タイトル不明')}
                </h3>
                <p className="text-[11px] sm:text-xs text-nico-navy/65 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                {data ? (
                  <>
                    {formattedDate && <span>配信日: {formattedDate}</span>}
                    <span>総時間: {hours}時間{mins}分</span>
                    <span>
                      タイムスタンプ:{' '}
                      <span className="font-bold font-mono tabular-nums text-nico-teal">
                        {data.timestamps.length}件
                      </span>
                    </span>
                    {hasChatData && (
                      <span>
                        チャット:{' '}
                        <span className="font-bold font-mono tabular-nums text-nico-teal">
                          {totalChatCount.toLocaleString('ja-JP')}件
                        </span>
                      </span>
                    )}
                    <a
                      href={`https://www.youtube.com/watch?v=${data.videoId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-nico-teal hover:underline font-bold inline-flex items-center gap-0.5"
                    >
                      <span>YouTube元動画</span>
                      <span aria-hidden="true">↗</span>
                    </a>
                  </>
                ) : (
                  'データを解析中...'
                )}
              </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 self-end sm:self-center shrink-0">
              {liveCommentNotice?.status === 'checking' && (
                <span className="text-[11px] font-bold text-nico-navy/60 inline-flex items-center gap-1">
                  <span className="nico-emoji" aria-hidden="true">🔄</span>
                  <span>更新確認中...</span>
                </span>
              )}
              {liveCommentNotice?.status === 'updated' && (
                <span className="text-[11px] font-bold bg-nico-sub text-nico-navy px-2.5 py-0.5 rounded-full inline-flex items-center gap-1">
                  <span className="nico-emoji" aria-hidden="true">✨</span>
                  <span>
                    {liveCommentNotice.addedCount > 0
                      ? `+${liveCommentNotice.addedCount}件を反映`
                      : '最新に更新'}
                  </span>
                </span>
              )}
              <button
                type="button"
                onClick={onClose}
                className="text-xs font-bold px-2.5 py-1 rounded-lg border border-nico-navy/15 bg-nico-main/60 hover:bg-nico-main text-nico-navy cursor-pointer shrink-0"
              >
                ✕ 閉じる
              </button>
            </div>
          </div>

          {data && topHighlightItem && (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-nico-main/55 border border-nico-sub/70 rounded-xl px-3.5 py-2.5">
              <div className="min-w-0 flex-1">
                <div className="text-[10px] font-extrabold text-nico-teal flex items-center gap-1">
                  <span className="nico-emoji" aria-hidden="true">🔥</span>
                  <span>いちばん盛り上がった瞬間</span>
                </div>
                <div className="text-xs sm:text-sm font-extrabold text-nico-navy truncate mt-0.5">
                  <span className="font-mono tabular-nums mr-1.5 text-nico-navy/75">
                    {topHighlightItem.time}
                  </span>
                  <span>{topHighlightItem.label}</span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onPlayTimestamp(topHighlightItem)}
                  className="nico-btn-cta bg-nico-coral hover:bg-nico-coral/95 active:translate-y-[1px] active:shadow-none text-nico-navy font-extrabold text-xs sm:text-sm px-4 py-2 rounded-xl shadow-[0_2px_0_rgba(53,44,78,0.22)] cursor-pointer inline-flex items-center gap-1.5 transition-all"
                >
                  <span aria-hidden="true">▶</span>
                  <span>ここをすぐ再生</span>
                </button>
                {onPlayDigest && data.timestamps.length >= 3 && (
                  <button
                    type="button"
                    onClick={() => onPlayDigest(data)}
                    className="nico-btn-sub bg-nico-sub hover:bg-nico-sub/90 active:translate-y-[1px] text-nico-navy border border-nico-navy/20 font-extrabold text-xs sm:text-sm px-3.5 py-2 rounded-xl cursor-pointer inline-flex items-center gap-1 transition-all"
                    title="この配信の見どころ6場面を約3分で自動連続再生"
                  >
                    <span className="nico-emoji" aria-hidden="true">⚡</span>
                    <span>3分ダイジェスト</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {data && (
            <div className="nico-graph-zone bg-nico-main/35 border border-nico-navy/15 rounded-lg p-3 sm:p-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 mb-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="font-heading font-normal text-xs sm:text-sm text-nico-navy flex items-center gap-1.5">
                    <span className="nico-emoji" aria-hidden="true">📈</span>
                    <span>配信の盛り上がり推移</span>
                    <span className="font-sans text-[10px] font-normal text-nico-navy/65">
                      （全{allTsBars.length}件
                      {multiOverlapCount > 0 ? `／うち複数人${multiOverlapCount}箇所` : ''}）
                    </span>
                  </h4>
                  <button
                    type="button"
                    onClick={() => setShowGraphGuide((prev) => !prev)}
                    aria-expanded={showGraphGuide}
                    className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-nico-base border border-nico-navy/15 text-nico-navy/75 hover:text-nico-navy hover:bg-nico-main/60 transition-colors cursor-pointer"
                  >
                    {showGraphGuide ? '見方を閉じる ▴' : '？グラフの見方'}
                  </button>
                </div>
                <span className="text-[10px] sm:text-[11px] text-nico-navy/60 font-normal">
                  クリックするとその付近の動画が開きます
                </span>
              </div>

              {showGraphGuide && (
                <div className="mb-2 px-3 py-2 rounded-lg bg-nico-base border border-nico-navy/15 text-[11px] text-nico-navy/80 space-y-1 leading-relaxed">
                  <p>
                    <strong className="text-nico-coral">赤棒</strong>：YouTubeコメント欄のタイムスタンプ（何人の視聴者が同じ場面に付けたか）
                  </p>
                  <p>
                    <strong className="text-nico-teal">青線</strong>：配信中のライブチャット数（1分あたりの実測件数・山が高いほど大盛り上がり）
                  </p>
                  <p className="text-[10px] text-nico-navy/60">
                    ※YouTubeの公開コメント・チャットリプレイからの自動集計です。炎マークは特に盛り上がった場面の目安です。
                  </p>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 mb-2 px-2.5 py-1.5 rounded bg-nico-base border border-nico-navy/15 text-[10px] sm:text-[11px]">
                <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                  <button
                    type="button"
                    onClick={onToggleTsLine}
                    className={`flex items-center gap-1.5 px-2 py-0.5 rounded border transition-opacity cursor-pointer ${
                      showTsLine
                        ? 'border-nico-coral/50 bg-nico-coral/15 text-nico-navy opacity-100'
                        : 'border-nico-navy/15 bg-nico-main/30 text-nico-navy/45 opacity-55'
                    }`}
                    title="クリックでタイムスタンプ棒グラフの表示/非表示を切り替え"
                  >
                    <span className="w-2.5 h-3 rounded-[2px] bg-nico-coral inline-block" />
                    <span className="font-bold">赤棒：全タイムスタンプ</span>
                    <span className="text-nico-navy/65 hidden md:inline">
                      （1件はやや薄め・重複は濃く高く）
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={onToggleChatLine}
                    disabled={!hasChatData}
                    className={`flex items-center gap-1.5 px-2 py-0.5 rounded border transition-opacity ${
                      !hasChatData
                        ? 'border-nico-navy/15 bg-nico-main/25 text-nico-navy/45 opacity-55 cursor-not-allowed'
                        : showChatLine
                        ? 'border-nico-teal/40 bg-nico-teal/10 text-nico-navy opacity-100 cursor-pointer'
                        : 'border-nico-navy/15 bg-nico-main/30 text-nico-navy/45 opacity-55 cursor-pointer'
                    }`}
                    title={
                      hasChatData
                        ? 'クリックでライブチャット量線の表示/非表示を切り替え'
                        : 'この配信にはライブチャット量データがありません'
                    }
                  >
                    <span className="w-3 h-[2.5px] rounded-full bg-nico-teal inline-block" />
                    <span className="font-bold">青線：ライブチャット量</span>
                    <span className="text-nico-navy/65 hidden md:inline">
                      {hasChatData ? '（1分あたりの件数）' : '（データなし）'}
                    </span>
                  </button>
                </div>

                <span className="text-[10px] text-nico-navy/60 hidden sm:inline">
                  凡例をクリックで表示ON/OFF
                </span>
              </div>

              <div className="min-h-[26px] mb-1.5 px-2.5 py-1 rounded bg-nico-base border border-nico-navy/15 text-[11px] flex items-center justify-between gap-2">
                {hoverPreview ? (
                  <>
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono font-bold text-nico-coral shrink-0">
                        {hoverPreview.displayTime}
                      </span>
                      <span className="font-bold text-nico-navy truncate">
                        {hoverPreview.targetLabel}
                      </span>
                      {hoverPreview.overlapCount >= 2 && (
                        <span className="bg-nico-teal/15 text-nico-teal border border-nico-teal/35 text-[10px] px-1.5 py-0.5 rounded-full font-bold shrink-0 inline-flex items-center gap-0.5">
                          <span className="nico-emoji" aria-hidden="true">🔥</span>
                          <span>{hoverPreview.overlapCount}人が設定</span>
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {hasChatData && hoverPreview.chatPerMinAtScene > 0 && (
                        <span className="text-[10px] text-nico-navy/65 hidden sm:inline font-mono tabular-nums">
                          チャット {hoverPreview.chatPerMinAtScene}件/分
                        </span>
                      )}
                      <span className="text-[10px] text-[#D44E32] font-bold">
                        クリックで再生 ↗
                      </span>
                    </div>
                  </>
                ) : (
                  <span className="text-nico-navy/55">
                    グラフの上をなぞるかタップするとシーン名が表示され、クリックで動画を再生できます
                  </span>
                )}
              </div>

              {mobileGraphMinWidthPx > 0 && (
                <div className="md:hidden mb-1.5 flex items-center justify-between gap-2 text-[10px] font-bold text-nico-teal bg-nico-teal/10 border border-nico-teal/25 rounded-lg px-2.5 py-1">
                  <span>👆 グラフは横にスクロールして拡大タップできます</span>
                  <span className="font-mono shrink-0">← スワイプ →</span>
                </div>
              )}

              <div className="flex items-stretch gap-1.5">
                {showTsLine && allTsBars.length > 0 && (
                  <div className="flex flex-col justify-between text-[9px] sm:text-[10px] font-mono text-nico-coral py-0.5 pb-5 select-none shrink-0 text-right w-8 sm:w-9">
                    <span>{tsYAxisMax}人</span>
                    <span>
                      {tsYAxisMax % 2 === 0
                        ? `${tsYAxisMax / 2}人`
                        : `${(tsYAxisMax / 2).toFixed(1)}人`}
                    </span>
                    <span>0</span>
                  </div>
                )}

                <div className="flex-1 min-w-0 overflow-x-auto md:overflow-visible pb-1 md:pb-0">
                  <div
                    style={
                      mobileGraphMinWidthPx > 0
                        ? ({
                            '--nico-graph-mobile-w': `${mobileGraphMinWidthPx}px`,
                          } as React.CSSProperties)
                        : undefined
                    }
                    className={
                      mobileGraphMinWidthPx > 0
                        ? 'min-w-[var(--nico-graph-mobile-w)] md:min-w-0 md:w-full'
                        : 'w-full'
                    }
                  >
                <div className="relative w-full h-24 sm:h-28 bg-nico-base border border-nico-navy/15 rounded overflow-visible select-none">
                  <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-nico-navy/10 pointer-events-none" />

                  {hourGridMarks.map((mark) => (
                    <div
                      key={`hour_grid_${mark.hour}`}
                      style={{ left: `${mark.leftPercent}%` }}
                      className="absolute inset-y-0 border-l border-dashed border-nico-navy/10 opacity-70 pointer-events-none"
                      aria-hidden="true"
                    >
                      <span
                        className={`absolute top-0.5 left-1 text-[8px] sm:text-[9px] font-mono tabular-nums text-nico-navy/60 bg-nico-base/85 px-1 rounded leading-tight ${
                          hourGridMarks.length > 7 && mark.hour % 2 === 1
                            ? 'hidden sm:inline'
                            : ''
                        }`}
                      >
                        {mark.hour}h
                      </span>
                    </div>
                  ))}

                  <svg
                    viewBox="0 0 1000 100"
                    preserveAspectRatio="none"
                    className="w-full h-full block pointer-events-none"
                  >
                    {showChatLine && hasChatData && wavePoints.length > 0 && (
                      <>
                        <path d={chatAreaPath} fill="rgba(30, 109, 133, 0.12)" />
                        <path
                          d={chatLinePath}
                          fill="none"
                          stroke="var(--accent-teal, #1E6D85)"
                          strokeWidth="1.6"
                        />
                      </>
                    )}

                    {showTsLine &&
                      allTsBars.map((bar) => {
                        const linearRatio = Math.min(
                          1,
                          Math.max(0, bar.overlapCount / tsYAxisMax)
                        );
                        const barHeight = Math.max(4, linearRatio * 92);
                        const centerX = (bar.xCenterPercent / 100) * 1000;
                        const xPos = Math.max(
                          0,
                          Math.min(1000 - barWidth, centerX - barWidth / 2)
                        );
                        const yPos = 96 - barHeight;
                        const isHovered = hoverPreview?.barIndex === bar.index;
                        const isMulti = bar.overlapCount >= 2;
                        const matchesMood = activeMoodFilter
                          ? matchesMoodPreset(
                              activeMoodFilter,
                              bar.targetLabel,
                              bar.moodMask
                            )
                          : true;

                        return (
                          <g key={`bar_group_${bar.index}`}>
                            {isHovered && (
                              <rect
                                x={xPos}
                                y={0}
                                width={barWidth}
                                height={100}
                                fill="rgba(255, 124, 96, 0.22)"
                              />
                            )}
                            <rect
                              x={xPos}
                              y={yPos}
                              width={barWidth}
                              height={barHeight}
                              rx="1"
                              fill={
                                !matchesMood
                                  ? 'rgba(255, 124, 96, 0.16)'
                                  : isHovered
                                  ? '#FF7C60'
                                  : activeMoodFilter
                                  ? '#FF7C60'
                                  : isMulti
                                  ? 'rgba(255, 124, 96, 0.96)'
                                  : 'rgba(255, 124, 96, 0.72)'
                              }
                            />
                          </g>
                        );
                      })}
                  </svg>

                  <div className="absolute inset-0 pointer-events-none z-20">
                    {!showTsLine && (!showChatLine || !hasChatData) ? (
                      <div className="w-full h-full flex items-center justify-center px-3">
                        <span className="text-[11px] font-bold text-nico-navy/55 bg-nico-base/90 px-2.5 py-1 rounded-full border border-nico-navy/15">
                          上の凡例から赤棒・青線の表示をオンにしてください
                        </span>
                      </div>
                    ) : (
                      highlightBars.map((bar) => {
                      const tsRatio = Math.min(
                        1,
                        Math.max(0, bar.overlapCount / tsYAxisMax)
                      );
                      const topNorm = Math.max(
                        showTsLine ? tsRatio : 0.06,
                        showChatLine && hasChatData ? bar.chatNormalizedNear : 0.06
                      );
                      const topPercent = Math.max(0, 96 - topNorm * 92 - 14);
                      return (
                        <button
                          key={`hl_${bar.index}`}
                          type="button"
                          onClick={() =>
                            onPlayTimestamp({
                              time: bar.displayTime,
                              seconds: bar.targetSeconds,
                              label: bar.targetLabel,
                              source: '盛り上がり推移',
                              authors: ['集計'],
                              count: Math.max(1, bar.overlapCount),
                            })
                          }
                            onMouseEnter={() =>
                              setHoverPreview({
                                displayTime: bar.displayTime,
                                targetLabel: bar.targetLabel,
                                targetSeconds: bar.targetSeconds,
                                overlapCount: bar.overlapCount,
                                chatPerMinAtScene: bar.chatPerMinAtScene,
                                isHighlight: bar.isHighlight,
                                barIndex: bar.index,
                              })
                            }
                          aria-label={`${bar.displayTime} ${bar.targetLabel} を再生`}
                          style={{
                            left: `${bar.xCenterPercent}%`,
                            top: `${topPercent}%`,
                            transform: 'translate(-50%, -50%)',
                          }}
                          className="nico-icon-btn absolute pointer-events-auto z-20 p-1 sm:p-1.5 rounded-full hover:scale-125 active:scale-95 transition-transform cursor-pointer focus-visible:outline-2 focus-visible:outline-nico-sub focus:outline-none"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src="/lottie/highlight-icon.png?v=2"
                            alt=""
                            aria-hidden="true"
                            width={24}
                            height={24}
                            className="w-5 h-5 sm:w-6 sm:h-6 object-contain drop-shadow-sm select-none pointer-events-none"
                          />
                        </button>
                      );
                    })
                    )}
                  </div>

                  <div className="absolute inset-0">
                    {interactiveBars.map((bar) => {
                      const widthPct = Math.max(
                        0.25,
                        bar.hitEndPercent - bar.hitStartPercent
                      );
                      return (
                        <button
                          key={bar.index}
                          type="button"
                          tabIndex={-1}
                          style={{
                            left: `${bar.hitStartPercent}%`,
                            width: `${widthPct}%`,
                          }}
                            onMouseEnter={() =>
                              setHoverPreview({
                                displayTime: bar.displayTime,
                                targetLabel: bar.targetLabel,
                                targetSeconds: bar.targetSeconds,
                                overlapCount: bar.overlapCount,
                                chatPerMinAtScene: bar.chatPerMinAtScene,
                                isHighlight: bar.isHighlight,
                                barIndex: bar.index,
                              })
                            }
                          onMouseLeave={() =>
                            setHoverPreview((prev) =>
                              prev?.barIndex === bar.index ? null : prev
                            )
                          }
                          onFocus={() =>
                            setHoverPreview({
                              displayTime: bar.displayTime,
                              targetLabel: bar.targetLabel,
                              targetSeconds: bar.targetSeconds,
                              overlapCount: bar.overlapCount,
                              chatPerMinAtScene: bar.chatPerMinAtScene,
                              isHighlight: bar.isHighlight,
                              barIndex: bar.index,
                            })
                          }
                          onBlur={() =>
                            setHoverPreview((prev) =>
                              prev?.barIndex === bar.index ? null : prev
                            )
                          }
                          onClick={() =>
                            onPlayTimestamp({
                              time: bar.displayTime,
                              seconds: bar.targetSeconds,
                              label: bar.targetLabel,
                              source: '盛り上がり推移',
                              authors: ['集計'],
                              count: Math.max(1, bar.overlapCount),
                            })
                          }
                          aria-label={`${bar.displayTime} ${bar.targetLabel} を再生`}
                          className="nico-graph-hit-btn absolute top-0 h-full cursor-pointer focus:outline-none bg-transparent"
                        />
                      );
                    })}
                  </div>
                </div>
                  <div className="flex justify-between text-[10px] sm:text-[11px] text-nico-navy/55 mt-1 px-1 font-mono">
                    <span>0:00</span>
                    <span>{formatDurationAxisLabel(effectiveDurationSeconds / 2)}</span>
                    <span>{formatDurationAxisLabel(effectiveDurationSeconds)}</span>
                  </div>
                  </div>
                </div>

                {showChatLine && hasChatData && (
                  <div className="flex flex-col justify-between text-[9px] sm:text-[10px] font-mono tabular-nums text-nico-teal py-0.5 pb-5 select-none shrink-0 text-left w-12 sm:w-14">
                    <span>{maxChatPerMin}件/分</span>
                    <span>{Math.round(maxChatPerMin / 2)}件/分</span>
                    <span>0件/分</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {data && (
            <div className="space-y-2">
              {archiveMoodCounts.size > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold text-nico-navy/65 mr-0.5">
                    この配信の気分で絞る:
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveMoodFilter(null)}
                    aria-pressed={activeMoodFilter === null}
                    className={`text-[11px] font-bold px-2.5 py-1 rounded-full border transition-colors cursor-pointer ${
                      activeMoodFilter === null
                        ? 'bg-nico-sub text-nico-navy border-nico-navy/25 font-extrabold'
                        : 'bg-nico-base text-nico-navy/75 border-nico-navy/15 hover:bg-nico-main/60'
                    }`}
                  >
                    すべて ({data.timestamps.length})
                  </button>
                  {MOOD_PRESETS.map((preset) => {
                    const count = archiveMoodCounts.get(preset.id) ?? 0;
                    if (count === 0) return null;
                    const isSelected = activeMoodFilter === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          setActiveMoodFilter(isSelected ? null : preset.id)
                        }
                        aria-pressed={isSelected}
                        className={`text-[11px] font-bold px-2.5 py-1 rounded-full border transition-colors cursor-pointer inline-flex items-center gap-1 ${
                          isSelected
                            ? 'bg-nico-sub text-nico-navy border-nico-navy/25 font-extrabold'
                            : 'bg-nico-base text-nico-navy/80 border-nico-navy/15 hover:bg-nico-main/60'
                        }`}
                      >
                        <span className="nico-emoji" aria-hidden="true">
                          {preset.emoji}
                        </span>
                        <span>{preset.shortLabel}</span>
                        <span className="font-mono tabular-nums text-[10px] opacity-75">
                          ({count})
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="border border-nico-navy/15 rounded-lg divide-y divide-nico-navy/10 bg-nico-base max-h-[340px] sm:max-h-[380px] overflow-y-auto">
                {filteredTimestamps.length === 0 ? (
                  <div className="p-6 text-center space-y-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/logo/question-mascot.png"
                      alt=""
                      aria-hidden="true"
                      width={64}
                      height={64}
                      className="nico-emoji w-16 h-16 mx-auto object-contain select-none pointer-events-none"
                    />
                    <p className="text-sm text-nico-navy/65">
                      タイムスタンプが見つかりませんでした
                    </p>
                  </div>
                ) : (
                  filteredTimestamps.map((item, idx) => {
                  const authorName = item.authors?.[0] || '視聴者';
                  const count = item.count || 1;
                  const otherCount = count - 1;

                  return (
                    <div
                      key={`${item.seconds}_${idx}`}
                      className="p-2.5 sm:p-3 flex items-center gap-2.5 sm:gap-3 text-xs sm:text-sm hover:bg-nico-main/40 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => onPlayTimestamp(item)}
                        className="flex-1 min-w-0 flex items-center gap-2.5 sm:gap-3 text-left cursor-pointer group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-nico-sub rounded"
                      >
                        <span className="font-mono font-bold text-[#D44E32] w-14 sm:w-16 shrink-0 group-hover:underline">
                          {item.time}
                        </span>
                        <span className="flex-1 flex flex-wrap items-center gap-1.5 sm:gap-2 text-nico-navy">
                          <span>{item.label}</span>
                          {count > 1 && (
                            <span className="bg-nico-teal/15 text-nico-teal border border-nico-teal/35 text-[11px] sm:text-xs px-2 sm:px-2.5 py-0.5 rounded-full font-bold shrink-0 inline-flex items-center gap-0.5">
                              <span className="nico-emoji" aria-hidden="true">🔥</span>
                              <span>{count}人が設定</span>
                            </span>
                          )}
                        </span>
                      </button>
                      {onToggleBookmark && (
                        <div className="shrink-0">
                          <BookmarkButton
                            bookmarked={Boolean(
                              bookmarkedIdSet?.has(`${data.videoId}_${item.seconds}`)
                            )}
                            onToggle={() => onToggleBookmark(item)}
                          />
                        </div>
                      )}
                      <span className="text-xs text-nico-navy/50 shrink-0 hidden sm:inline">
                        [{item.source}: {authorName}{' '}
                        {otherCount > 0 ? `他${otherCount}人` : ''}]
                      </span>
                    </div>
                  );
                })
              )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
