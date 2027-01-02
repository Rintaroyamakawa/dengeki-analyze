'use client';

import { useMemo, useState } from 'react';
import MascotLoader from '@/components/MascotLoader';
import { formatPublishedDate } from '@/lib/format';
import {
  getMoodHighlightSegments,
  getMoodPresetById,
  matchesMoodPreset,
  type MoodPresetId,
} from '@/lib/moodPresets';
import {
  createSearchMatcher,
  getHighlightSegments,
  normalizeSearchText,
  toHiraganaNormalized,
} from '@/lib/search';
import type {
  CrossTimestampHit,
  SearchIndexVideoEntry,
} from '@/types/archive';

export type PreparedSearchEntry = {
  videoId: string;
  title: string;
  publishedAt: string | null;
  dateMs: number;
  timestamps: Array<{
    seconds: number;
    time: string;
    label: string;
    count: number;
    hiraLabel: string;
    normLabel: string;
    moodMask?: number;
  }>;
};

export function prepareSearchIndexEntries(
  items: SearchIndexVideoEntry[]
): PreparedSearchEntry[] {
  return items.map((entry) => {
    const ms = entry.p ? new Date(entry.p).getTime() : 0;
    return {
      videoId: entry.v,
      title: entry.t,
      publishedAt: entry.p,
      dateMs: Number.isFinite(ms) ? ms : 0,
      timestamps: entry.ts.map(([seconds, time, label, count, moodMask]) => ({
        seconds,
        time,
        label,
        count,
        hiraLabel: toHiraganaNormalized(label),
        normLabel: normalizeSearchText(label),
        ...(typeof moodMask === 'number' ? { moodMask } : {}),
      })),
    };
  });
}

type ArchiveHitGroup = {
  videoId: string;
  videoTitle: string;
  publishedAt: string | null;
  dateMs: number;
  maxOverlap: number;
  hits: CrossTimestampHit[];
};

const INITIAL_HITS_PER_ARCHIVE = 4;
const MAX_VISIBLE_ARCHIVES = 30;

type CrossSearchPanelProps = {
  rawQuery: string;
  deferredQuery: string;
  activeMoodId?: MoodPresetId | null;
  sortOrder: 'newest' | 'oldest' | 'timestamps';
  entries: PreparedSearchEntry[];
  isLoadingIndex: boolean;
  onSelectHit: (hit: CrossTimestampHit) => void;
  onSelectArchive?: (videoId: string) => void;
  onClearQuery?: () => void;
  onClearMood?: () => void;
};

export default function CrossSearchPanel({
  rawQuery,
  deferredQuery,
  activeMoodId = null,
  sortOrder,
  entries,
  isLoadingIndex,
  onSelectHit,
  onSelectArchive,
  onClearQuery,
  onClearMood,
}: CrossSearchPanelProps) {
  const activeMood = getMoodPresetById(activeMoodId);
  const [expandedArchiveIds, setExpandedArchiveIds] = useState<Set<string>>(
    () => new Set()
  );

  const { groups, totalArchiveHits, totalTimestampHits } = useMemo(() => {
    const matcher = createSearchMatcher(deferredQuery);
    if ((!matcher && !activeMoodId) || entries.length === 0) {
      return {
        groups: [] as ArchiveHitGroup[],
        totalArchiveHits: 0,
        totalTimestampHits: 0,
      };
    }

    const builtGroups: ArchiveHitGroup[] = [];
    let tsTotal = 0;

    for (const entry of entries) {
      const archiveHits: CrossTimestampHit[] = [];
      let maxOverlap = 0;

      for (const ts of entry.timestamps) {
        const textOk = matcher ? matcher.matches(ts.hiraLabel, ts.normLabel) : true;
        const moodOk = activeMoodId
          ? matchesMoodPreset(activeMoodId, ts.label, ts.moodMask)
          : true;
        if (textOk && moodOk) {
          if (ts.count > maxOverlap) maxOverlap = ts.count;
          archiveHits.push({
            videoId: entry.videoId,
            videoTitle: entry.title,
            publishedAt: entry.publishedAt,
            item: {
              seconds: ts.seconds,
              time: ts.time,
              label: ts.label,
              count: ts.count,
              source: activeMood ? `気分: ${activeMood.label}` : 'クロス検索',
              authors: [],
            },
          });
        }
      }

      if (archiveHits.length > 0) {
        if (sortOrder === 'timestamps') {
          archiveHits.sort((a, b) => {
            const diff = (b.item.count || 1) - (a.item.count || 1);
            if (diff !== 0) return diff;
            return a.item.seconds - b.item.seconds;
          });
        } else {
          archiveHits.sort((a, b) => a.item.seconds - b.item.seconds);
        }
        tsTotal += archiveHits.length;
        builtGroups.push({
          videoId: entry.videoId,
          videoTitle: entry.title,
          publishedAt: entry.publishedAt,
          dateMs: entry.dateMs,
          maxOverlap,
          hits: archiveHits,
        });
      }
    }

    builtGroups.sort((a, b) => {
      if (sortOrder === 'timestamps') {
        if (b.hits.length !== a.hits.length) return b.hits.length - a.hits.length;
        if (b.maxOverlap !== a.maxOverlap) return b.maxOverlap - a.maxOverlap;
        return b.dateMs - a.dateMs;
      }
      if (b.dateMs !== a.dateMs) {
        return sortOrder === 'newest' ? b.dateMs - a.dateMs : a.dateMs - b.dateMs;
      }
      return b.hits.length - a.hits.length;
    });

    return {
      groups: builtGroups.slice(0, MAX_VISIBLE_ARCHIVES),
      totalArchiveHits: builtGroups.length,
      totalTimestampHits: tsTotal,
    };
  }, [deferredQuery, activeMoodId, activeMood, entries, sortOrder]);

  if (!rawQuery.trim() && !activeMood) return null;

  const headingText =
    activeMood && rawQuery.trim()
      ? `${activeMood.label} × 「${rawQuery.trim()}」の検索結果`
      : activeMood
      ? `${activeMood.label} の名場面`
      : `「${rawQuery.trim()}」の検索結果`;

  const handleClearAll = () => {
    setExpandedArchiveIds(new Set());
    onClearQuery?.();
    onClearMood?.();
  };

  const toggleExpandArchive = (videoId: string) => {
    setExpandedArchiveIds((prev) => {
      const next = new Set(prev);
      if (next.has(videoId)) {
        next.delete(videoId);
      } else {
        next.add(videoId);
      }
      return next;
    });
  };

  return (
    <div className="bg-nico-base border-2 border-nico-sub rounded-xl p-3.5 sm:p-4 shadow-xs space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="font-bold text-nico-navy flex flex-wrap items-center gap-1.5">
          <span className="nico-emoji" aria-hidden="true">
            {activeMood ? activeMood.emoji : '🔎'}
          </span>
          <span>{headingText}</span>
          <span className="bg-nico-sub text-nico-navy px-2 py-0.5 rounded-full font-extrabold font-mono tabular-nums">
            {totalArchiveHits}配信・{totalTimestampHits}件
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-nico-navy/60 font-mono">
            {isLoadingIndex ? '検索データを読み込み中...' : `対象: ${entries.length}配信`}
          </span>
          {(onClearQuery || onClearMood) && (
            <button
              type="button"
              onClick={handleClearAll}
              className="text-[11px] font-bold px-2 py-0.5 rounded-lg border border-nico-navy/15 bg-nico-main/60 hover:bg-nico-main text-nico-navy cursor-pointer"
            >
              ✕ 解除
            </button>
          )}
        </div>
      </div>

      {isLoadingIndex && entries.length === 0 ? (
        <MascotLoader
          size="sm"
          label="検索インデックスを読み込んでいます..."
          className="py-4"
        />
      ) : groups.length === 0 ? (
        <div className="py-5 text-center space-y-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo/question-mascot.png"
            alt=""
            aria-hidden="true"
            width={80}
            height={80}
            className="nico-emoji w-16 h-16 sm:w-20 sm:h-20 mx-auto object-contain select-none pointer-events-none"
          />
          <p className="text-xs text-nico-navy/70">
            該当する見どころ（タイムスタンプ）は見つかりませんでした。
          </p>
          {(onClearQuery || onClearMood) && (
            <button
              type="button"
              onClick={handleClearAll}
              className="nico-btn-sub bg-nico-sub hover:bg-nico-sub/90 text-nico-navy font-extrabold text-xs px-4 py-1.5 rounded-xl border border-nico-navy/15 cursor-pointer"
            >
              検索をクリア
            </button>
          )}
        </div>
      ) : (
        <>
          {totalArchiveHits > groups.length && (
            <p className="text-[11px] text-nico-navy/60">
              ヒット配信が多いため上位{groups.length}配信を表示しています（下のアーカイブ一覧も絞り込み済みです）。
            </p>
          )}
          <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-0.5">
            {groups.map((group) => {
              const dateLabel = formatPublishedDate(group.publishedAt);
              const isExpanded = expandedArchiveIds.has(group.videoId);
              const visibleHits = isExpanded
                ? group.hits
                : group.hits.slice(0, INITIAL_HITS_PER_ARCHIVE);
              const remainingCount = group.hits.length - visibleHits.length;

              return (
                <div
                  key={group.videoId}
                  className="rounded-xl border border-nico-navy/15 bg-nico-base overflow-hidden"
                >
                  <div className="bg-nico-main/45 px-2.5 sm:px-3 py-2 border-b border-nico-navy/10 flex items-center gap-2.5 sm:gap-3">
                    <button
                      type="button"
                      onClick={() => onSelectHit(group.hits[0])}
                      className="relative w-20 sm:w-24 aspect-video rounded-lg overflow-hidden border border-nico-navy/15 bg-nico-navy/10 shrink-0 cursor-pointer group focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-nico-sub"
                      title={`この配信の最初のヒット（${group.hits[0].item.time}）を再生`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`https://i.ytimg.com/vi/${group.videoId}/mqdefault.jpg`}
                        alt={group.videoTitle}
                        width={128}
                        height={72}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-xs sm:text-sm text-nico-navy line-clamp-2 leading-snug">
                        {group.videoTitle}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] sm:text-[11px] text-nico-navy/60">
                        {dateLabel && (
                          <span className="font-mono tabular-nums">{dateLabel}</span>
                        )}
                        <span className="bg-nico-sub/80 text-nico-navy font-extrabold px-2 py-0.5 rounded-full font-mono tabular-nums">
                          {group.hits.length}件ヒット
                        </span>
                      </div>
                    </div>
                    {onSelectArchive && (
                      <button
                        type="button"
                        onClick={() => onSelectArchive(group.videoId)}
                        className="shrink-0 text-[11px] font-bold px-2.5 py-1.5 rounded-lg border border-nico-navy/15 bg-nico-base hover:bg-nico-sub/45 text-nico-navy cursor-pointer whitespace-nowrap inline-flex items-center gap-1"
                        title="この配信の盛り上がりグラフと全タイムスタンプを開く"
                      >
                        <span className="nico-emoji" aria-hidden="true">📈</span>
                        <span className="hidden sm:inline">グラフ</span>
                      </button>
                    )}
                  </div>

                  <div className="divide-y divide-nico-navy/10">
                    {visibleHits.map((hit, idx) => {
                      const segments = deferredQuery.trim()
                        ? getHighlightSegments(hit.item.label, deferredQuery)
                        : activeMood
                        ? getMoodHighlightSegments(hit.item.label, activeMood)
                        : [{ text: hit.item.label, highlighted: false }];

                      return (
                        <button
                          key={`${hit.videoId}_${hit.item.seconds}_${idx}`}
                          type="button"
                          onClick={() => onSelectHit(hit)}
                          className="w-full text-left px-2.5 sm:px-3 py-2 hover:bg-nico-main/35 focus-visible:bg-nico-main/35 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-nico-sub transition-colors cursor-pointer flex items-center justify-between gap-2 text-xs sm:text-sm"
                        >
                          <div className="flex items-start sm:items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
                            <span className="font-mono tabular-nums font-bold text-[#D44E32] shrink-0">
                              ▶ {hit.item.time}
                            </span>
                            <div className="min-w-0 flex-1 font-bold text-nico-navy break-words flex flex-wrap items-center gap-1.5">
                              <span>
                                {segments.map((seg, i) =>
                                  seg.highlighted ? (
                                    <mark
                                      key={i}
                                      className="bg-nico-sub text-nico-navy font-extrabold px-1 rounded"
                                    >
                                      {seg.text}
                                    </mark>
                                  ) : (
                                    <span key={i}>{seg.text}</span>
                                  )
                                )}
                              </span>
                              {(hit.item.count || 1) > 1 && (
                                <span className="bg-nico-teal/15 text-nico-teal border border-nico-teal/35 text-[10px] px-1.5 py-0.5 rounded-full font-bold inline-flex items-center gap-0.5">
                                  <span className="nico-emoji" aria-hidden="true">🔥</span>
                                  <span>{hit.item.count}人</span>
                                </span>
                              )}
                            </div>
                          </div>
                          <span className="text-[11px] font-bold text-[#D44E32] shrink-0">
                            再生 ↗
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {(remainingCount > 0 || isExpanded) && (
                    <button
                      type="button"
                      onClick={() => toggleExpandArchive(group.videoId)}
                      className="w-full py-1.5 text-[11px] font-bold text-nico-navy/75 hover:text-nico-navy bg-nico-main/25 hover:bg-nico-main/50 border-t border-nico-navy/10 cursor-pointer transition-colors"
                    >
                      {isExpanded
                        ? '▲ 折りたたむ'
                        : `▾ この配信の残り${remainingCount}件も見る`}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
