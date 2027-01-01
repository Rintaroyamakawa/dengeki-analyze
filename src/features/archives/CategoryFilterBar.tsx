'use client';

import { splitLeadingEmoji } from '@/lib/emojiStrip';

type CategoryGroupSection = {
  title: string;
  categories: string[];
};

type CategoryFilterBarProps = {
  totalArchiveCount: number;
  bookmarkCount: number;
  selectedCategory: string;
  isMenuOpen: boolean;
  groupedSections: CategoryGroupSection[];
  categoryCounts: Map<string, number>;
  onSelectCategory: (cat: string) => void;
  onToggleMenu: () => void;
};

export default function CategoryFilterBar({
  totalArchiveCount,
  selectedCategory,
  isMenuOpen,
  groupedSections,
  categoryCounts,
  onSelectCategory,
  onToggleMenu,
}: CategoryFilterBarProps) {
  const totalCategoryCount = groupedSections.reduce(
    (sum, g) => sum + g.categories.length,
    0
  );
  const selectedParts =
    selectedCategory !== 'all' && selectedCategory !== 'bookmarks'
      ? splitLeadingEmoji(selectedCategory)
      : null;

  return (
    <div className="nico-panel bg-nico-base border border-nico-navy/15 rounded-xl px-3.5 py-2 sm:px-4 sm:py-2.5 shadow-xs space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={onToggleMenu}
            aria-expanded={isMenuOpen}
            className="flex items-center gap-1.5 font-extrabold text-nico-navy hover:text-nico-teal transition-colors cursor-pointer shrink-0"
          >
            <span className="nico-emoji" aria-hidden="true">📂</span>
            <span>カテゴリ絞り込み</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectCategory('all')}
            className={`text-[11px] font-bold px-2.5 py-1 rounded-full cursor-pointer ${
              selectedCategory === 'all'
                ? 'nico-btn-sub bg-nico-sub text-nico-navy ring-1 ring-nico-navy/15'
                : 'nico-btn-soft bg-nico-main/55 hover:bg-nico-main text-nico-navy'
            }`}
          >
            すべて ({totalArchiveCount})
          </button>

          {selectedParts && (
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-nico-sub text-nico-navy shadow-xs ring-1 ring-nico-navy/20 inline-flex items-center gap-1.5">
              <span className="inline-flex items-center gap-1">
                {selectedParts.emoji && (
                  <span className="nico-emoji" aria-hidden="true">
                    {selectedParts.emoji}
                  </span>
                )}
                <span>{selectedParts.label}</span>
              </span>
              <button
                type="button"
                onClick={() => onSelectCategory('all')}
                className="hover:opacity-70 cursor-pointer"
                aria-label="絞り込み解除"
              >
                ✕
              </button>
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleMenu}
          aria-expanded={isMenuOpen}
          className="nico-btn-soft bg-nico-main/60 hover:bg-nico-main text-nico-navy border border-nico-navy/15 font-bold text-[11px] px-2.5 py-1 rounded-lg cursor-pointer shrink-0"
        >
          {isMenuOpen
            ? '▲ 閉じる'
            : `▼ カテゴリを開く (${totalCategoryCount})`}
        </button>
      </div>

      {isMenuOpen && (
        <div className="space-y-2.5 pt-2 border-t border-nico-navy/10">
          {groupedSections.map((group) => {
            if (group.categories.length === 0) return null;

            return (
              <div key={group.title} className="space-y-1">
                <div className="flex items-center gap-2 text-[10px] font-extrabold text-nico-navy/70">
                  <span className="shrink-0">{group.title}</span>
                  <span className="h-[1px] flex-1 bg-nico-navy/12" />
                </div>
                <div className="flex flex-wrap gap-1">
                  {group.categories.map((cat) => {
                    const count = categoryCounts.get(cat) ?? 0;
                    const parts = splitLeadingEmoji(cat);
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => onSelectCategory(cat)}
                        className={`text-[11px] font-bold px-2.5 py-1 rounded-full cursor-pointer inline-flex items-center gap-1 ${
                          selectedCategory === cat
                            ? 'nico-btn-sub bg-nico-sub text-nico-navy ring-1 ring-nico-navy/15'
                            : 'nico-btn-soft bg-nico-main/50 hover:bg-nico-main text-nico-navy'
                        }`}
                      >
                        {parts.emoji && (
                          <span className="nico-emoji" aria-hidden="true">{parts.emoji}</span>
                        )}
                        <span>{parts.label} ({count})</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
