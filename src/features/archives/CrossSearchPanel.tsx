'use client';

import { useMemo } from 'react';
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

type CrossSearchPanelProps = {
  rawQuery: string;
  deferredQuery: string;
  activeMoodId?: MoodPresetId | null;
  sortOrder: 'newest' | 'oldest' | 'timestamps';
  entries: PreparedSearchEntry[];
  isLoadingIndex: boolean;
  onSelectHit: (hit: CrossTimestampHit) => void;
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
  onClearQuery,
  onClearMood,
}: CrossSearchPanelProps) {
  const activeMood = getMoodPresetById(activeMoodId);

  const { hits, totalHits } = useMemo(() => {
    const matcher = createSearchMatcher(deferredQuery);
    if ((!matcher && !activeMoodId) || entries.length === 0) {
      return { hits: [] as CrossTimestampHit[], totalHits: 0 };
    }

    const matched: Array<CrossTimestampHit & { dateMs: number; overlapCount: number }> = [];

    for (const entry of entries) {
      for (const ts of entry.timestamps) {
        const textOk = matcher ? matcher.matches(ts.hiraLabel, ts.normLabel) : true;
        const moodOk = activeMoodId
          ? matchesMoodPreset(activeMoodId, ts.label, ts.moodMask)
          : true;
        if (textOk && moodOk) {
          matched.push({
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
            dateMs: entry.dateMs,
            overlapCount: ts.count,
          });
        }
      }
    }

    matched.sort((a, b) => {
      if (sortOrder === 'timestamps') {
        if (b.overlapCount !== a.overlapCount) return b.overlapCount - a.overlapCount;
        if (b.dateMs !== a.dateMs) return b.dateMs - a.dateMs;
        return a.item.seconds - b.item.seconds;
      }
      if (b.dateMs !== a.dateMs) {
        return sortOrder === 'newest' ? b.dateMs - a.dateMs : a.dateMs - b.dateMs;
      }
      return a.item.seconds - b.item.seconds;
    });

    const maxVisible = 100;
    return {
      hits: matched.slice(0, maxVisible).map((m) => ({
        videoId: m.videoId,
        videoTitle: m.videoTitle,
        publishedAt: m.publishedAt,
        item: m.item,
      })),
      totalHits: matched.length,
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
    onClearQuery?.();
    onClearMood?.();
  };

  return (
    <div className="bg-nico-base border-2 border-nico-sub rounded-xl p-3.5 sm:p-4 shadow-xs space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="font-bold text-nico-navy flex flex-wrap items-center gap-1.5">
          <span className="nico-emoji" aria-hidden="true">
            {activeMood ? activeMood.emoji : '🔎'}
          </span>
          <span>{headingText}</span>
          <span className="bg-nico-sub text-nico-navy px-2 py-0.5 rounded-full font-extrabold">
            {totalHits}件ヒット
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
      ) : hits.length === 0 ? (
        <div className="py-5 text-center space-y-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo/question-mascot.png"
            alt=""
            aria-hidden="true"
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
          {totalHits > hits.length && (
            <p className="text-[11px] text-nico-navy/60">
              件数が多いため上位{hits.length}件を表示しています。
            </p>
          )}
          <div className="divide-y divide-nico-navy/10 border border-nico-navy/15 rounded-lg max-h-[340px] overflow-y-auto">
            {hits.map((hit, idx) => {
              const segments = deferredQuery.trim()
                ? getHighlightSegments(hit.item.label, deferredQuery)
                : activeMood
                ? getMoodHighlightSegments(hit.item.label, activeMood)
                : [{ text: hit.item.label, highlighted: false }];
              const dateLabel = formatPublishedDate(hit.publishedAt);
              return (
                <button
                  key={`${hit.videoId}_${hit.item.seconds}_${idx}`}
                  type="button"
                  onClick={() => onSelectHit(hit)}
                  className="w-full text-left p-2.5 sm:p-3 hover:bg-nico-main/40 focus-visible:bg-nico-main/40 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-nico-sub transition-colors cursor-pointer flex items-start sm:items-center justify-between gap-2.5 sm:gap-3 text-xs sm:text-sm"
                >
                  <div className="flex items-start sm:items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                    <span className="font-mono font-bold text-[#D44E32] shrink-0">
                      ▶ {hit.item.time}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-nico-navy break-words flex flex-wrap items-center gap-1.5">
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
                          <span className="bg-nico-teal/15 text-nico-teal border border-nico-teal/35 text-[10px] sm:text-[11px] px-2 py-0.5 rounded-full font-bold inline-flex items-center gap-0.5">
                            <span className="nico-emoji" aria-hidden="true">🔥</span>
                            <span>{hit.item.count}人が設定</span>
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-nico-navy/70 truncate mt-0.5">
                        {hit.videoTitle}
                        {dateLabel && (
                          <span className="ml-2 font-mono text-nico-navy/50">
                            ({dateLabel})
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-[#D44E32] shrink-0">
                    再生 ↗
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
