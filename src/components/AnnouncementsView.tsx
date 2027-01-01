'use client';

import Link from 'next/link';
import type { AnnouncementCategory, AnnouncementItem } from '@/types/archive';

type AnnouncementsViewProps = {
  announcements: AnnouncementItem[];
  loading: boolean;
  unreadIdSet: Set<string>;
};

const CATEGORY_META: Record<
  AnnouncementCategory,
  { icon: string; label: string; badgeClass: string }
> = {
  update: {
    icon: '✨',
    label: 'アップデート',
    badgeClass: 'bg-nico-sub text-nico-navy border-nico-navy/15',
  },
  maintenance: {
    icon: '🛠️',
    label: 'メンテナンス',
    badgeClass: 'bg-nico-coral/20 text-nico-navy border-nico-coral/35',
  },
  info: {
    icon: '📢',
    label: 'おしらせ',
    badgeClass: 'bg-nico-teal/15 text-nico-teal border-nico-teal/30',
  },
};

function formatPublishedDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat('ja-JP', {
      timeZone: 'Asia/Tokyo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return d.toISOString().slice(0, 16).replace('T', ' ');
  }
}

export default function AnnouncementsView({
  announcements,
  loading,
  unreadIdSet,
}: AnnouncementsViewProps) {
  if (loading) {
    return (
      <div className="space-y-3">
        {[0, 1].map((i) => (
          <div
            key={i}
            className="h-28 bg-nico-main/55 border border-nico-navy/10 rounded-xl animate-pulse"
          />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <p className="text-xs text-nico-navy/70">
          運営からのアップデート情報や重要なおしらせを掲載しています。
        </p>
        <Link
          href="/settings?tab=ichiniko"
          className="text-[11px] font-bold text-nico-teal hover:underline inline-flex items-center gap-1 shrink-0"
        >
          <span className="nico-emoji" aria-hidden="true">⚙️</span>
          <span>アップデート通知の設定</span>
        </Link>
      </div>

      {announcements.length === 0 ? (
        <section className="nico-panel bg-nico-base border border-nico-navy/15 rounded-xl p-8 text-center text-nico-navy/70 text-sm space-y-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo/empty-mascot.png"
            alt=""
            aria-hidden="true"
            className="nico-emoji w-20 h-20 sm:w-24 sm:h-24 mx-auto object-contain select-none pointer-events-none"
          />
          <p className="font-bold">現在表示できるおしらせはありません。</p>
        </section>
      ) : (
        <div className="space-y-3">
          {announcements.map((item) => {
            const meta = CATEGORY_META[item.category] ?? CATEGORY_META.info;
            const isUnread = unreadIdSet.has(item.id);
            return (
              <article
                key={item.id}
                className={`nico-panel rounded-xl border p-4 sm:p-5 space-y-2.5 shadow-xs transition-colors ${
                  item.pinned
                    ? 'bg-nico-main/60 border-nico-sub'
                    : 'bg-nico-base border-nico-navy/15'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${meta.badgeClass}`}
                    >
                      <span className="nico-emoji" aria-hidden="true">
                        {meta.icon}
                      </span>
                      <span>{meta.label}</span>
                    </span>
                    {item.pinned && (
                      <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-nico-navy text-nico-sub">
                        <span className="nico-emoji" aria-hidden="true">📌</span>
                        <span>固定</span>
                      </span>
                    )}
                    {isUnread && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-mono font-extrabold bg-nico-coral text-nico-navy">
                        NEW
                      </span>
                    )}
                  </div>
                  <time
                    dateTime={item.publishedAt}
                    className="font-mono tabular-nums text-[11px] text-nico-navy/55"
                  >
                    {formatPublishedDate(item.publishedAt)}
                  </time>
                </div>

                <h3 className="font-heading font-normal text-base sm:text-lg text-nico-navy leading-snug">
                  {item.title}
                </h3>

                <p className="text-xs sm:text-sm text-nico-navy/85 leading-relaxed whitespace-pre-line break-words">
                  {item.body}
                </p>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
