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
  bookmarkCount,
  selectedCategory,
  isMenuOpen,
  groupedSections,
  categoryCounts,
  onSelectCategory,
  onToggleMenu,
}: CategoryFilterBarProps) {
  return (
    <div className="nico-panel bg-nico-base border border-nico-navy/15 rounded-xl p-3.5 sm:p-4 shadow-xs space-y-3">
      <div className="text-xs font-bold text-nico-navy/75 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onToggleMenu}
          className="flex items-center gap-1.5 text-left hover:text-nico-navy transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5">
            <span className="nico-emoji" aria-hidden="true">📂</span>
            <span>カテゴリ・シリーズで絞り込み</span>
          </span>
          <span className="hidden sm:inline text-[11px] font-normal text-nico-navy/50">
            （{isMenuOpen ? 'クリックで閉じる' : 'クリックで開く'}）
          </span>
        </button>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {selectedCategory !== 'all' && (
            <button
              type="button"
              onClick={() => onSelectCategory('all')}
              className="text-[#D44E32] hover:underline text-xs cursor-pointer"
            >
              ✕ 解除
            </button>
          )}
          <button
            type="button"
            onClick={onToggleMenu}
            className="nico-btn-soft bg-nico-main/70 hover:bg-nico-main text-nico-navy font-bold text-[11px] px-2.5 py-1 rounded-lg cursor-pointer"
          >
            {isMenuOpen ? '▲ 閉じる' : '▼ 一覧を開く'}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => onSelectCategory('all')}
          className={`text-xs font-bold px-3 py-1.5 rounded-full cursor-pointer ${
            selectedCategory === 'all'
              ? 'nico-btn-sub bg-nico-sub text-nico-navy ring-1 ring-nico-navy/15'
              : 'nico-btn-soft bg-nico-main/55 hover:bg-nico-main text-nico-navy'
          }`}
        >
          すべて ({totalArchiveCount})
        </button>

        <button
          type="button"
          onClick={() => onSelectCategory('bookmarks')}
          className={`text-xs font-bold px-3 py-1.5 rounded-full flex items-center gap-1.5 cursor-pointer ${
            selectedCategory === 'bookmarks'
              ? 'nico-btn-sub bg-nico-sub text-nico-navy ring-1 ring-nico-navy/15'
              : 'nico-btn-soft bg-nico-main/70 hover:bg-nico-sub/55 text-nico-navy border border-nico-sub'
          }`}
        >
          <img
            src="/lottie/nicosuko_bookmark_on_picture.png"
            alt=""
            aria-hidden="true"
            className="nico-emoji w-4 h-4 object-contain select-none pointer-events-none"
          />
          マイ切り抜きポイント ({bookmarkCount})
        </button>

        {!isMenuOpen &&
          selectedCategory !== 'all' &&
          selectedCategory !== 'bookmarks' && (() => {
            const parts = splitLeadingEmoji(selectedCategory);
            return (
              <span className="text-xs font-bold px-3 py-1.5 rounded-full bg-nico-sub text-nico-navy shadow-xs ring-1 ring-nico-navy/20 flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1">
                  <span>選択中:</span>
                  {parts.emoji && (
                    <span className="nico-emoji" aria-hidden="true">{parts.emoji}</span>
                  )}
                  <span>{parts.label}</span>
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
            );
          })()}
      </div>

      {isMenuOpen && (
        <div className="space-y-3.5 pt-2 border-t border-nico-navy/10">
          {groupedSections.map((group) => {
            if (group.categories.length === 0) return null;

            return (
              <div key={group.title} className="space-y-1.5">
                <div className="flex items-center gap-2 text-[11px] font-extrabold text-nico-navy/75">
                  <span className="shrink-0">{group.title}</span>
                  <span className="h-[1px] flex-1 bg-nico-navy/15" />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {group.categories.map((cat) => {
                    const count = categoryCounts.get(cat) ?? 0;
                    const parts = splitLeadingEmoji(cat);
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => onSelectCategory(cat)}
                        className={`text-xs font-bold px-3 py-1.5 rounded-full cursor-pointer inline-flex items-center gap-1 ${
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
