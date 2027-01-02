'use client';

import { useMemo, useState } from 'react';
import {
  DIGEST_STARTER_COURSES,
  type DigestStarterCourse,
} from '@/lib/digestBuilder';
import { formatPublishedDate } from '@/lib/format';
import { createSearchMatcher, normalizeSearchText, toHiraganaNormalized } from '@/lib/search';
import type { ArchiveItem } from '@/types/archive';

type DigestSortMode = 'newest' | 'peak' | 'longest';

type DigestViewProps = {
  archives: ArchiveItem[];
  loadingCourseId: string | null;
  loadingVideoId: string | null;
  onPlayStarterCourse: (course: DigestStarterCourse) => void;
  onPlayArchiveDigest: (archive: ArchiveItem) => void;
  onSelectArchive: (videoId: string, title?: string) => void;
};

function formatDurationBadge(seconds?: number): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return '';
  const totalMin = Math.round(seconds / 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h > 0) return `${h}時間${m.toString().padStart(2, '0')}分`;
  return `${m}分`;
}

export default function DigestView({
  archives,
  loadingCourseId,
  loadingVideoId,
  onPlayStarterCourse,
  onPlayArchiveDigest,
  onSelectArchive,
}: DigestViewProps) {
  const [query, setQuery] = useState('');
  const [sortMode, setSortMode] = useState<DigestSortMode>('newest');
  const [visibleCount, setVisibleCount] = useState(18);

  const eligibleArchives = useMemo(() => {
    let list = archives.filter((a) => (a.timestampCount ?? 0) >= 3);

    const matcher = createSearchMatcher(query);
    if (matcher) {
      list = list.filter((a) => {
        const hira = toHiraganaNormalized(a.title || '');
        const norm = normalizeSearchText(a.title || '');
        return matcher.matches(hira, norm);
      });
    }

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortMode === 'peak') {
        const diff = (b.maxChatPerMin ?? 0) - (a.maxChatPerMin ?? 0);
        if (diff !== 0) return diff;
      } else if (sortMode === 'longest') {
        const diff = (b.duration ?? 0) - (a.duration ?? 0);
        if (diff !== 0) return diff;
      }
      const dateA = new Date(a.publishedAt || a.updatedAt || 0).getTime();
      const dateB = new Date(b.publishedAt || b.updatedAt || 0).getTime();
      return dateB - dateA;
    });

    return sorted;
  }, [archives, query, sortMode]);

  const longStreamCount = useMemo(
    () => archives.filter((a) => (a.duration ?? 0) >= 6 * 3600).length,
    [archives]
  );

  return (
    <section className="space-y-5 sm:space-y-6">
      {/* 統一ヒーローヘッダー */}
      <div className="nico-panel bg-nico-base border border-nico-navy/15 border-l-4 border-l-nico-sub rounded-xl p-4 sm:p-5 shadow-xs space-y-2">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-nico-sub/85 border border-nico-navy/20 flex items-center justify-center shrink-0 text-nico-navy shadow-xs">
            <svg
              className="w-6 h-6 sm:w-7 sm:h-7"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" fill="currentColor" />
            </svg>
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-heading font-normal text-xl sm:text-2xl text-nico-navy leading-tight">
                <span className="nico-heading-accent">3分ダイジェスト</span>
              </h2>
              <span className="font-mono tabular-nums text-[11px] font-extrabold bg-nico-sub/70 text-nico-navy border border-nico-navy/15 px-2.5 py-0.5 rounded-full shrink-0">
                名場面6本を自動尺で連続再生
              </span>
            </div>
            <p className="text-xs text-nico-navy/75 mt-1 leading-snug">
              6時間超えの長尺配信（{longStreamCount}本）も、チャット爆発＆名場面だけ自動ピックアップして約3分で一気見できます！
            </p>
          </div>
        </div>
      </div>

      {/* セクション1：テーマ別 3分入門コース4選 */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-heading font-normal text-base sm:text-lg text-nico-navy flex items-center gap-1.5">
            <span className="nico-emoji" aria-hidden="true">🎮</span>
            <span className="nico-heading-accent">迷ったらコレ！テーマ別3分コース</span>
          </h3>
          <span className="text-[11px] text-nico-navy/60">
            押すだけで名場面6本を連続再生（途中で本編へ切替OK）
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {DIGEST_STARTER_COURSES.map((course) => {
            const isLoading = loadingCourseId === course.id;
            return (
              <button
                key={course.id}
                type="button"
                disabled={Boolean(loadingCourseId)}
                onClick={() => onPlayStarterCourse(course)}
                className={`group nico-card-lift bg-nico-base border border-nico-navy/15 hover:border-nico-sub border-l-4 ${course.accentClass} rounded-xl p-4 text-left cursor-pointer disabled:opacity-60 flex flex-col justify-between gap-3`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-heading font-normal text-base sm:text-lg text-nico-navy group-hover:text-[#D44E32] transition-colors">
                      <span className="nico-emoji" aria-hidden="true">
                        {course.emoji}
                      </span>
                      <span>{course.title}</span>
                    </span>
                    <span className="text-[10px] font-extrabold bg-nico-sub/80 text-nico-navy border border-nico-navy/15 px-2 py-0.5 rounded-full shrink-0">
                      {course.badge}
                    </span>
                  </div>
                  <p className="text-xs text-nico-navy/70 leading-relaxed">
                    {course.subtitle}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-nico-navy/10">
                  <span className="font-mono text-[11px] font-bold text-nico-teal">
                    ⚡ 厳選6シーン ・ 約3分（自動尺調整）
                  </span>
                  <span className="nico-btn-sub bg-nico-sub text-nico-navy text-xs font-extrabold px-3 py-1 rounded-lg inline-flex items-center gap-1">
                    <span aria-hidden="true">▶</span>
                    <span>{isLoading ? '準備中...' : '再生する'}</span>
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* セクション2：配信ごとの3分ダイジェスト一覧 */}
      <div className="space-y-3.5">
        <div className="nico-panel bg-nico-base border border-nico-navy/15 rounded-xl p-3.5 sm:p-4 shadow-xs space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-heading font-normal text-base sm:text-lg text-nico-navy flex items-center gap-1.5">
              <span className="nico-emoji" aria-hidden="true">🎬</span>
              <span className="nico-heading-accent">配信ごとの3分ダイジェスト</span>
              <span className="font-mono tabular-nums text-[11px] font-extrabold bg-nico-sub/70 text-nico-navy border border-nico-navy/15 px-2 py-0.5 rounded-full">
                {eligibleArchives.length}配信対応
              </span>
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <span
                className="nico-emoji absolute left-3 top-1/2 -translate-y-1/2 text-nico-navy/50 text-xs pointer-events-none"
                aria-hidden="true"
              >
                🔍
              </span>
              <input
                id="digest-search-input"
                name="digestQuery"
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setVisibleCount(18);
                }}
                placeholder="配信タイトルで絞り込み（例：マリオ・ゼルダ・ポケモン）"
                className="nico-search-input border border-nico-navy/25 bg-nico-base text-nico-navy pl-8 pr-8 py-1.5 rounded-xl text-xs sm:text-sm w-full focus:outline-none focus:ring-2 focus:ring-nico-sub"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="絞り込みをクリア"
                  className="nico-icon-btn absolute right-2.5 top-1/2 -translate-y-1/2 text-nico-navy/50 hover:text-nico-navy text-xs cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>

            <div
              role="group"
              aria-label="ダイジェストの並び替え"
              className="inline-flex items-center rounded-xl bg-nico-main/60 border border-nico-navy/15 p-0.5 text-[11px] shrink-0"
            >
              {(
                [
                  ['newest', '新しい順'],
                  ['peak', '🔥 熱量順'],
                  ['longest', '⏳ 長時間順'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setSortMode(mode)}
                  aria-pressed={sortMode === mode}
                  className={`px-2.5 py-1 rounded-lg font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    sortMode === mode
                      ? 'nico-btn-sub bg-nico-sub text-nico-navy'
                      : 'text-nico-navy/70 hover:text-nico-navy'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {eligibleArchives.length === 0 ? (
          <div className="nico-panel bg-nico-base border border-nico-navy/15 rounded-xl p-8 text-center text-xs sm:text-sm text-nico-navy/70 space-y-2.5">
            <p className="font-bold">該当する配信が見つかりませんでした。</p>
            <button
              type="button"
              onClick={() => setQuery('')}
              className="nico-btn-sub bg-nico-sub text-nico-navy font-extrabold text-xs px-4 py-1.5 rounded-xl cursor-pointer"
            >
              すべて表示に戻す
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {eligibleArchives.slice(0, visibleCount).map((item) => {
                const durLabel = formatDurationBadge(item.duration);
                const dateLabel = formatPublishedDate(item.publishedAt || item.updatedAt);
                const isBusy = loadingVideoId === item.videoId;
                return (
                  <article
                    key={item.videoId}
                    className="nico-card-lift bg-nico-base border border-nico-navy/15 hover:border-nico-sub rounded-xl p-3 sm:p-3.5 flex flex-col justify-between gap-2.5"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onPlayArchiveDigest(item)}
                        className="group relative w-28 sm:w-32 aspect-video rounded-lg overflow-hidden bg-nico-navy border border-nico-navy/15 shrink-0 cursor-pointer"
                        title="この配信の3分ダイジェストを再生"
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
                        {durLabel && (
                          <span className="absolute bottom-1 right-1 bg-nico-navy/90 text-white font-mono tabular-nums text-[10px] font-bold px-1.5 py-0.5 rounded">
                            {durLabel} → 3分
                          </span>
                        )}
                      </button>

                      <div className="min-w-0 flex-1 space-y-1">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onPlayArchiveDigest(item)}
                          className="text-left block w-full cursor-pointer group"
                        >
                          <h4 className="text-xs sm:text-sm font-extrabold text-nico-navy group-hover:text-[#D44E32] transition-colors line-clamp-2 leading-snug">
                            {item.title}
                          </h4>
                        </button>
                        <div className="text-[11px] text-nico-navy/60 font-mono flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          {dateLabel && <span>{dateLabel}</span>}
                          <span>⚡ 見どころ {item.timestampCount}件</span>
                          {(item.maxChatPerMin ?? 0) > 0 && (
                            <span className="text-nico-teal font-bold">
                              🔥 最大{item.maxChatPerMin}件/分
                            </span>
                          )}
                        </div>
                        {item.topHighlight && (
                          <div className="text-[11px] text-nico-navy/75 truncate">
                            最熱: <span className="font-mono">{item.topHighlight.time}</span>{' '}
                            {item.topHighlight.label}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-nico-navy/10">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onPlayArchiveDigest(item)}
                        className="nico-btn-cta bg-nico-coral hover:bg-nico-coral/95 text-nico-navy font-extrabold text-xs px-3.5 py-1.5 rounded-xl cursor-pointer inline-flex items-center gap-1 disabled:opacity-50"
                      >
                        <span aria-hidden="true">▶</span>
                        <span>{isBusy ? 'ダイジェスト作成中...' : '3分ダイジェスト再生'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectArchive(item.videoId, item.title)}
                        className="nico-btn-soft bg-nico-main/70 hover:bg-nico-main text-nico-navy border border-nico-navy/15 font-bold text-xs px-3 py-1.5 rounded-xl cursor-pointer"
                      >
                        📊 グラフ
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>

            {eligibleArchives.length > visibleCount && (
              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + 18)}
                  className="nico-btn-sub bg-nico-sub hover:bg-nico-sub/90 text-nico-navy font-extrabold text-xs sm:text-sm px-5 py-2.5 rounded-xl cursor-pointer"
                >
                  もっと見る（残り {eligibleArchives.length - visibleCount} 配信）
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
