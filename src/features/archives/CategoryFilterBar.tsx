'use client';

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
    <div className="bg-white border rounded-xl p-3.5 sm:p-4 shadow-sm space-y-3">
      <div className="text-xs font-bold text-gray-500 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onToggleMenu}
          className="flex items-center gap-1.5 text-left hover:text-gray-800 transition-colors cursor-pointer"
        >
          <span>📂 カテゴリ・シリーズで絞り込み</span>
          <span className="hidden sm:inline text-[11px] font-normal text-gray-400">
            （{isMenuOpen ? 'クリックで閉じる' : 'クリックで開く'}）
          </span>
        </button>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {selectedCategory !== 'all' && (
            <button
              type="button"
              onClick={() => onSelectCategory('all')}
              className="text-blue-600 hover:underline text-xs cursor-pointer"
            >
              ✕ 解除
            </button>
          )}
          <button
            type="button"
            onClick={onToggleMenu}
            className="bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-[11px] px-2.5 py-1 rounded-md transition-colors cursor-pointer"
          >
            {isMenuOpen ? '▲ 閉じる' : '▼ 一覧を開く'}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => onSelectCategory('all')}
          className={`text-xs font-bold px-3 py-1.5 rounded-full transition-all cursor-pointer ${
            selectedCategory === 'all'
              ? 'bg-blue-600 text-white shadow'
              : 'bg-gray-100 hover:bg-gray-200 text-gray-700'
          }`}
        >
          すべて ({totalArchiveCount})
        </button>

        <button
          type="button"
          onClick={() => onSelectCategory('bookmarks')}
          className={`text-xs font-bold px-3 py-1.5 rounded-full transition-all flex items-center gap-1.5 cursor-pointer ${
            selectedCategory === 'bookmarks'
              ? 'bg-amber-500 text-white shadow'
              : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200'
          }`}
        >
          <img
            src="/lottie/nicosuko_bookmark_on_picture.png"
            alt="マイ切り抜きポイント"
            className="w-4 h-4 object-contain select-none pointer-events-none"
          />
          マイ切り抜きポイント ({bookmarkCount})
        </button>

        {!isMenuOpen &&
          selectedCategory !== 'all' &&
          selectedCategory !== 'bookmarks' && (
            <span className="text-xs font-bold px-3 py-1.5 rounded-full bg-blue-600 text-white shadow flex items-center gap-1.5">
              <span>選択中: {selectedCategory}</span>
              <button
                type="button"
                onClick={() => onSelectCategory('all')}
                className="hover:text-blue-200 cursor-pointer"
                aria-label="絞り込み解除"
              >
                ✕
              </button>
            </span>
          )}
      </div>

      {isMenuOpen && (
        <div className="space-y-3.5 pt-2 border-t border-gray-100">
          {groupedSections.map((group) => {
            if (group.categories.length === 0) return null;

            return (
              <div key={group.title} className="space-y-1.5">
                <div className="flex items-center gap-2 text-[11px] font-extrabold text-gray-600">
                  <span className="shrink-0">{group.title}</span>
                  <span className="h-[1px] flex-1 bg-gray-200" />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {group.categories.map((cat) => {
                    const count = categoryCounts.get(cat) ?? 0;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => onSelectCategory(cat)}
                        className={`text-xs font-bold px-3 py-1.5 rounded-full transition-all cursor-pointer ${
                          selectedCategory === cat
                            ? 'bg-blue-600 text-white shadow'
                            : 'bg-gray-100 hover:bg-gray-200 text-gray-700'
                        }`}
                      >
                        {cat} ({count})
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
