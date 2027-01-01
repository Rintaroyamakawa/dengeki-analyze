'use client';

import { useRef } from 'react';
import { splitLeadingEmoji } from '@/lib/emojiStrip';
import { useModalA11y } from '@/lib/useModalA11y';

type CategoryGroupSection = {
  title: string;
  categories: string[];
};

type CategoryFilterBarProps = {
  totalArchiveCount: number;
  selectedCategory: string;
  isMenuOpen: boolean;
  groupedSections: CategoryGroupSection[];
  categoryCounts: Map<string, number>;
  onSelectCategory: (cat: string) => void;
  onClose: () => void;
};

/**
 * 「📂 カテゴリ」ボタンから開くポップアップ式カテゴリ選択モーダル。
 * 普段は画面の高さを一切占有せず、開いたときだけ押しやすいボタン一覧を表示する。
 */
export default function CategoryFilterBar({
  totalArchiveCount,
  selectedCategory,
  isMenuOpen,
  groupedSections,
  categoryCounts,
  onSelectCategory,
  onClose,
}: CategoryFilterBarProps) {
  const modalRef = useRef<HTMLDivElement | null>(null);
  useModalA11y(isMenuOpen, modalRef, onClose);

  if (!isMenuOpen) return null;

  const handlePick = (cat: string) => {
    onSelectCategory(cat);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-nico-navy/55 backdrop-blur-xs p-3 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="category-picker-title"
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[85dvh] overflow-y-auto rounded-2xl bg-nico-base border border-nico-navy/20 shadow-2xl p-4 sm:p-6 space-y-4 text-nico-navy focus:outline-none animate-fadeIn"
      >
        <div className="flex items-center justify-between gap-2 border-b border-nico-navy/15 pb-3">
          <div className="flex items-center gap-2 min-w-0">
            <span className="nico-emoji text-lg" aria-hidden="true">📂</span>
            <h2
              id="category-picker-title"
              className="font-heading font-normal text-base sm:text-lg text-nico-navy truncate"
            >
              見たいゲーム・カテゴリを選ぶ
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="text-xs font-bold px-2.5 py-1.5 rounded-lg border border-nico-navy/15 text-nico-navy hover:bg-nico-main/70 cursor-pointer shrink-0"
          >
            ✕ 閉じる
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handlePick('all')}
            className={`text-xs sm:text-sm font-extrabold px-4 py-2 rounded-full cursor-pointer transition-all ${
              selectedCategory === 'all'
                ? 'nico-btn-sub bg-nico-sub text-nico-navy ring-2 ring-nico-navy/25 shadow-xs'
                : 'nico-btn-soft bg-nico-main/70 hover:bg-nico-sub/60 text-nico-navy border border-nico-navy/15'
            }`}
          >
            すべて表示 ({totalArchiveCount})
          </button>
        </div>

        <div className="space-y-4">
          {groupedSections.map((group) => {
            if (group.categories.length === 0) return null;

            return (
              <div key={group.title} className="space-y-2">
                <div className="flex items-center gap-2 text-xs font-extrabold text-nico-navy/75">
                  <span className="shrink-0">{group.title}</span>
                  <span className="h-[1px] flex-1 bg-nico-navy/15" />
                </div>
                <div className="flex flex-wrap gap-2">
                  {group.categories.map((cat) => {
                    const count = categoryCounts.get(cat) ?? 0;
                    const parts = splitLeadingEmoji(cat);
                    const isSelected = selectedCategory === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => handlePick(cat)}
                        className={`text-xs sm:text-[13px] font-bold px-3.5 py-2 rounded-xl cursor-pointer inline-flex items-center gap-1.5 transition-all ${
                          isSelected
                            ? 'nico-btn-sub bg-nico-sub text-nico-navy ring-2 ring-nico-navy/25 shadow-xs'
                            : 'nico-btn-soft bg-nico-main/55 hover:bg-nico-sub/55 text-nico-navy border border-nico-navy/15'
                        }`}
                      >
                        {parts.emoji && (
                          <span className="nico-emoji" aria-hidden="true">
                            {parts.emoji}
                          </span>
                        )}
                        <span>{parts.label}</span>
                        <span className="font-mono tabular-nums text-[11px] opacity-70">
                          ({count})
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
