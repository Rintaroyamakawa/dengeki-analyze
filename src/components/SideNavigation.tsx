'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import type { ExplorerSection } from '@/lib/viewState';

type SideNavigationProps = {
  activeSection: ExplorerSection;
  isBookmarksSelected: boolean;
  archiveCount: number;
  bookmarkCount: number;
  isLocal: boolean;
  lastUpdatedTime: string;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectArchives: () => void;
  onSelectIchiniko: () => void;
  onSelectBookmarks: () => void;
  onOpenContact: () => void;
  onOpenCredit: () => void;
};

function NavContent({
  activeSection,
  isBookmarksSelected,
  archiveCount,
  bookmarkCount,
  isLocal,
  lastUpdatedTime,
  onSelectArchives,
  onSelectIchiniko,
  onSelectBookmarks,
  onOpenContact,
  onOpenCredit,
  onAfterNavigate,
}: Omit<SideNavigationProps, 'isMobileOpen' | 'onCloseMobile'> & {
  onAfterNavigate?: () => void;
}) {
  const isArchivesActive = activeSection === 'archives' && !isBookmarksSelected;
  const isIchinikoActive = activeSection === 'ichiniko';
  const isBookmarksActive = activeSection === 'archives' && isBookmarksSelected;

  const itemClass = (active: boolean) =>
    `w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs sm:text-[13px] transition-colors cursor-pointer text-left ${
      active
        ? 'bg-nico-sub text-nico-navy font-extrabold ring-1 ring-nico-navy/15 shadow-xs'
        : 'text-nico-navy/85 hover:bg-nico-main/70 hover:text-nico-navy font-bold'
    }`;

  return (
    <nav aria-label="サイトメニュー" className="space-y-3">
      <div className="space-y-1">
        <div className="px-2.5 pb-0.5 text-[10px] font-extrabold tracking-wider text-nico-navy/50">
          メイン
        </div>

        <button
          type="button"
          onClick={() => {
            onSelectArchives();
            onAfterNavigate?.();
          }}
          className={itemClass(isArchivesActive)}
          aria-current={isArchivesActive ? 'page' : undefined}
        >
          <span className="flex items-center gap-2 min-w-0">
            <span className="shrink-0">🎬</span>
            <span className="truncate">アーカイブ解析所</span>
          </span>
          <span className="font-mono tabular-nums text-[10px] text-nico-navy/65 shrink-0">
            {archiveCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            onSelectIchiniko();
            onAfterNavigate?.();
          }}
          className={itemClass(isIchinikoActive)}
          aria-current={isIchinikoActive ? 'page' : undefined}
        >
          <span className="flex items-center gap-2 min-w-0">
            <span className="shrink-0">✨</span>
            <span className="truncate">今日のいちニコ</span>
          </span>
          <span className="text-[10px] text-nico-navy/60 shrink-0">履歴</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onSelectBookmarks();
            onAfterNavigate?.();
          }}
          className={itemClass(isBookmarksActive)}
          aria-current={isBookmarksActive ? 'page' : undefined}
        >
          <span className="flex items-center gap-2 min-w-0">
            <span className="shrink-0">⚡</span>
            <span className="truncate">マイ切り抜き</span>
          </span>
          {bookmarkCount > 0 && (
            <span className="font-mono tabular-nums text-[10px] bg-nico-main text-nico-navy px-1.5 py-0.5 rounded-full shrink-0">
              {bookmarkCount}
            </span>
          )}
        </button>
      </div>

      <div className="border-t border-nico-navy/10 pt-3 space-y-1">
        <div className="px-2.5 pb-0.5 text-[10px] font-extrabold tracking-wider text-nico-navy/50">
          設定・サポート
        </div>

        <Link
          href="/settings"
          onClick={() => onAfterNavigate?.()}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs sm:text-[13px] font-bold text-nico-navy/85 hover:bg-nico-main/70 hover:text-nico-navy transition-colors"
        >
          <span className="shrink-0">⚙️</span>
          <span>設定</span>
        </Link>

        <button
          type="button"
          onClick={() => {
            onOpenContact();
            onAfterNavigate?.();
          }}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs sm:text-[13px] font-bold text-nico-navy/85 hover:bg-nico-main/70 hover:text-nico-navy transition-colors cursor-pointer text-left"
        >
          <span className="shrink-0">✉️</span>
          <span>お問い合わせ</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onOpenCredit();
            onAfterNavigate?.();
          }}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs sm:text-[13px] font-bold text-nico-navy/85 hover:bg-nico-main/70 hover:text-nico-navy transition-colors cursor-pointer text-left"
        >
          <span className="shrink-0">📜</span>
          <span>クレジット</span>
        </button>

        {isLocal && (
          <Link
            href="/admin"
            onClick={() => onAfterNavigate?.()}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs sm:text-[13px] font-bold text-nico-navy/85 hover:bg-nico-main/70 hover:text-nico-navy transition-colors"
          >
            <span className="shrink-0">🛠️</span>
            <span>データ管理</span>
          </Link>
        )}
      </div>

      <div className="border-t border-nico-navy/10 pt-2.5 px-2.5">
        <p className="text-[10px] font-mono text-nico-navy/55">
          最終反映: {lastUpdatedTime}
        </p>
      </div>
    </nav>
  );
}

export default function SideNavigation(props: SideNavigationProps) {
  const { isMobileOpen, onCloseMobile } = props;

  useEffect(() => {
    if (!isMobileOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseMobile();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMobileOpen, onCloseMobile]);

  return (
    <>
      {/* PC（lg以上）：左余白に常時表示の固定サイドバー */}
      <aside className="hidden lg:block lg:w-52 xl:w-56 shrink-0 sticky top-20 self-start">
        <div className="bg-nico-base border border-nico-navy/15 rounded-xl p-2.5 shadow-xs">
          <NavContent {...props} />
        </div>
      </aside>

      {/* スマホ・タブレット（lg未満）：左上≡ボタンで開閉するドロワー */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="メニュー"
        >
          <div
            className="fixed inset-0 bg-nico-navy/55 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 w-64 max-w-[82vw] h-full bg-nico-base border-r border-nico-navy/15 shadow-xl p-3.5 flex flex-col gap-3 overflow-y-auto">
            <div className="flex items-center justify-between border-b border-nico-navy/10 pb-2.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-lg shrink-0">⚡</span>
                <span className="font-heading font-normal text-sm text-nico-navy truncate">
                  ニコすこ！メニュー
                </span>
              </div>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="メニューを閉じる"
                className="text-nico-navy/65 hover:text-nico-navy hover:bg-nico-main/60 rounded-lg px-2 py-1 text-xs font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <NavContent {...props} onAfterNavigate={onCloseMobile} />
          </div>
        </div>
      )}
    </>
  );
}
