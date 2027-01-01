'use client';

import { memo } from 'react';
import { formatPublishedDate } from '@/lib/format';
import type { ArchiveItem } from '@/types/archive';

type ArchiveCardProps = {
  item: ArchiveItem;
  isSelected: boolean;
  onSelect: (videoId: string, title?: string) => void;
};

const ArchiveCard = memo(function ArchiveCard({
  item,
  isSelected,
  onSelect,
}: ArchiveCardProps) {
  const formattedDate = formatPublishedDate(item.publishedAt || item.updatedAt);
  const tsCount = item.timestampCount ?? 0;

  return (
    <button
      type="button"
      onClick={() => onSelect(item.videoId, item.title)}
      aria-pressed={isSelected}
      className={`group nico-card-lift bg-nico-base border rounded-xl overflow-hidden cursor-pointer flex flex-col w-full text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-nico-sub ${
        isSelected
          ? 'ring-2 ring-nico-sub border-nico-sub'
          : 'border-nico-navy/15 hover:border-nico-sub'
      }`}
    >
      <div className="aspect-video bg-nico-navy relative overflow-hidden w-full">
        <img
          src={`https://i.ytimg.com/vi/${item.videoId}/mqdefault.jpg`}
          alt={item.title}
          width={320}
          height={180}
          loading="lazy"
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
        />
        <div className="absolute inset-0 bg-nico-navy/0 group-hover:bg-nico-navy/25 transition-colors flex items-center justify-center">
          <span className="opacity-0 group-hover:opacity-100 bg-nico-sub text-nico-navy text-[11px] sm:text-xs font-extrabold px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full shadow ring-1 ring-nico-navy/15 transition-opacity inline-flex items-center gap-1">
            <span className="nico-emoji" aria-hidden="true">📊</span>
            <span>見どころを見る</span>
          </span>
        </div>
      </div>

      <div className="p-2 sm:p-3 flex-1 w-full flex flex-col justify-between gap-1.5 sm:gap-2.5">
        <h3 className="text-[11px] sm:text-xs font-bold text-nico-navy line-clamp-2 group-hover:text-[#D44E32] transition-colors leading-snug sm:leading-relaxed">
          {item.title}
        </h3>

        <div className="pt-1.5 sm:pt-2 border-t border-nico-navy/10 flex items-center justify-between text-[10px] sm:text-[11px] w-full">
          <span className="text-nico-navy/60 font-mono truncate">
            {formattedDate ?? '日付不明'}
          </span>
          <span
            className={`font-bold px-1.5 sm:px-2 py-0.5 rounded-full shrink-0 inline-flex items-center gap-0.5 ${
              tsCount >= 20
                ? 'bg-nico-teal/15 text-nico-teal border border-nico-teal/35'
                : tsCount > 0
                ? 'bg-nico-main text-nico-navy'
                : 'bg-nico-navy/5 text-nico-navy/50'
            }`}
          >
            <span className="nico-emoji" aria-hidden="true">⚡</span>
            <span>{tsCount > 0 ? `見どころ ${tsCount}` : '見どころなし'}</span>
          </span>
        </div>
      </div>
    </button>
  );
});

export default ArchiveCard;
