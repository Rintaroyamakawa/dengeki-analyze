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
    <div
      onClick={() => onSelect(item.videoId, item.title)}
      className={`group bg-white border rounded-xl overflow-hidden shadow-sm hover:shadow-md transition-all cursor-pointer flex flex-col ${
        isSelected ? 'ring-2 ring-blue-500 border-blue-500' : 'hover:border-blue-300'
      }`}
    >
      <div className="aspect-video bg-gray-900 relative overflow-hidden">
        <img
          src={`https://i.ytimg.com/vi/${item.videoId}/mqdefault.jpg`}
          alt={item.title}
          loading="lazy"
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
        />
        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors flex items-center justify-center">
          <span className="opacity-0 group-hover:opacity-100 bg-blue-600 text-white text-[11px] sm:text-xs font-bold px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full shadow transition-opacity">
            📊 見どころを解析
          </span>
        </div>
      </div>

      <div className="p-2 sm:p-3 flex-1 flex flex-col justify-between gap-1.5 sm:gap-2.5">
        <h3 className="text-[11px] sm:text-xs font-bold text-gray-800 line-clamp-2 group-hover:text-blue-600 transition-colors leading-snug sm:leading-relaxed">
          {item.title}
        </h3>

        <div className="pt-1.5 sm:pt-2 border-t border-gray-100 flex items-center justify-between text-[10px] sm:text-[11px]">
          <span className="text-gray-400 font-mono truncate">
            {formattedDate ?? '日付不明'}
          </span>
          <span
            className={`font-bold px-1.5 sm:px-2 py-0.5 rounded-full shrink-0 ${
              tsCount >= 20
                ? 'bg-orange-100 text-orange-700'
                : tsCount > 0
                ? 'bg-blue-50 text-blue-700'
                : 'bg-gray-100 text-gray-400'
            }`}
          >
            ⚡ {tsCount}件
          </span>
        </div>
      </div>
    </div>
  );
});

export default ArchiveCard;
