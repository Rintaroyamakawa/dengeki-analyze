'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import type { ExplorerSection } from '@/lib/viewState';

export type NavigationSharedProps = {
  activeSection: ExplorerSection;
  isBookmarksSelected: boolean;
  bookmarkCount: number;
  isLocal: boolean;
  isSynced: boolean;
  lastUpdatedTime: string;
  onSelectArchives: () => void;
  onSelectIchiniko: () => void;
  onSelectBookmarks: () => void;
  onOpenSyncModal: () => void;
  onOpenContact: () => void;
  onOpenCredit: () => void;
};

type SideNavigationProps = NavigationSharedProps & {
  isMobileOpen: boolean;
  onCloseMobile: () => void;
};

function NavContent({
  activeSection,
  isBookmarksSelected,
  bookmarkCount,
  isLocal,
  isSynced,
  lastUpdatedTime,
  onSelectArchives,
  onSelectIchiniko,
  onSelectBookmarks,
  onOpenSyncModal,
  onOpenContact,
  onOpenCredit,
  onAfterNavigate,
}: NavigationSharedProps & {
  onAfterNavigate?: () => void;
}) {
  const isArchivesActive = activeSection === 'archives' && !isBookmarksSelected;
  const isIchinikoActive = activeSection === 'ichiniko';
  const isBookmarksActive = activeSection === 'archives' && isBookmarksSelected;

  const itemClass = (active: boolean) =>
    `w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs whitespace-nowrap cursor-pointer text-left ${
      active
        ? 'nico-btn-sub bg-nico-sub text-nico-navy font-extrabold ring-1 ring-nico-navy/15'
        : 'text-nico-navy/85 hover:bg-nico-main/70 hover:text-nico-navy font-bold transition-colors'
    }`;

  return (
    <nav aria-label="サイトメニュー" className="space-y-2.5">
      <div className="space-y-0.5">
        <div className="px-2 pb-0.5 text-[10px] font-extrabold tracking-wider text-nico-navy/50 whitespace-nowrap">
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
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            {isArchivesActive && (
              <span className="nico-nav-cursor" aria-hidden="true">
                ▶
              </span>
            )}
            <span className="nico-emoji shrink-0" aria-hidden="true">🎬</span>
            <span>アーカイブ解析所</span>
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
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            {isIchinikoActive && (
              <span className="nico-nav-cursor" aria-hidden="true">
                ▶
              </span>
            )}
            <span className="nico-emoji shrink-0" aria-hidden="true">✨</span>
            <span>今日のいちニコ</span>
          </span>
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
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            {isBookmarksActive && (
              <span className="nico-nav-cursor" aria-hidden="true">
                ▶
              </span>
            )}
            <img
              src="/lottie/nicosuko_bookmark_on_picture.png"
              alt=""
              aria-hidden="true"
              className="nico-emoji w-4 h-4 object-contain shrink-0 select-none pointer-events-none"
            />
            <span>マイ切り抜き</span>
          </span>
          {bookmarkCount > 0 && (
            <span className="font-mono tabular-nums text-[10px] bg-nico-main text-nico-navy px-1.5 py-0.5 rounded-full shrink-0">
              {bookmarkCount}
            </span>
          )}
        </button>
      </div>

      <div className="border-t border-nico-navy/10 pt-2.5 space-y-0.5">
        <div className="px-2 pb-0.5 text-[10px] font-extrabold tracking-wider text-nico-navy/50 whitespace-nowrap">
          設定・サポート
        </div>

        <Link
          href="/settings"
          onClick={() => onAfterNavigate?.()}
          className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-bold text-nico-navy/85 hover:bg-nico-main/70 hover:text-nico-navy whitespace-nowrap transition-colors"
        >
          <span className="nico-emoji shrink-0" aria-hidden="true">⚙️</span>
          <span>設定</span>
        </Link>

        <button
          type="button"
          onClick={() => {
            onOpenSyncModal();
            onAfterNavigate?.();
          }}
          className="w-full flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg text-xs font-bold text-nico-navy/85 hover:bg-nico-main/70 hover:text-nico-navy whitespace-nowrap transition-colors cursor-pointer text-left"
        >
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            <span className="nico-emoji shrink-0" aria-hidden="true">☁️</span>
            <span>マルチ端末連携</span>
          </span>
          {isSynced && (
            <span className="text-[9px] font-extrabold bg-nico-teal/15 text-nico-teal border border-nico-teal/35 px-1.5 py-0.2 rounded-full shrink-0">
              連携中
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            onOpenContact();
            onAfterNavigate?.();
          }}
          className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-bold text-nico-navy/85 hover:bg-nico-main/70 hover:text-nico-navy whitespace-nowrap transition-colors cursor-pointer text-left"
        >
          <span className="nico-emoji shrink-0" aria-hidden="true">✉️</span>
          <span>お問い合わせ</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onOpenCredit();
            onAfterNavigate?.();
          }}
          className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-bold text-nico-navy/85 hover:bg-nico-main/70 hover:text-nico-navy whitespace-nowrap transition-colors cursor-pointer text-left"
        >
          <span className="nico-emoji shrink-0" aria-hidden="true">📜</span>
          <span>クレジット</span>
        </button>

        {isLocal && (
          <Link
            href="/admin"
            onClick={() => onAfterNavigate?.()}
            className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-bold text-nico-navy/85 hover:bg-nico-main/70 hover:text-nico-navy whitespace-nowrap transition-colors"
          >
            <span className="nico-emoji shrink-0" aria-hidden="true">🛠️</span>
            <span>データ管理</span>
          </Link>
        )}
      </div>

      <div className="border-t border-nico-navy/10 pt-2 px-2">
        <p className="text-[10px] font-mono text-nico-navy/50 leading-tight">
          最終反映
        </p>
        <p className="text-[10px] font-mono text-nico-navy/65 whitespace-nowrap leading-tight mt-0.5">
          {lastUpdatedTime}
        </p>
      </div>
    </nav>
  );
}

/**
 * スマホ・タブレット（lg未満）向け：ヘッダー直下に常時出る1タップ横スクロール上部ナビ
 */
export function MobileTopNavigation({
  activeSection,
  isBookmarksSelected,
  bookmarkCount,
  isLocal,
  isSynced,
  onSelectArchives,
  onSelectIchiniko,
  onSelectBookmarks,
  onOpenSyncModal,
  onOpenContact,
  onOpenCredit,
}: Omit<NavigationSharedProps, 'lastUpdatedTime'>) {
  const isArchivesActive = activeSection === 'archives' && !isBookmarksSelected;
  const isIchinikoActive = activeSection === 'ichiniko';
  const isBookmarksActive = activeSection === 'archives' && isBookmarksSelected;

  const pillClass = (active: boolean) =>
    `inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs whitespace-nowrap shrink-0 cursor-pointer ${
      active
        ? 'nico-btn-sub bg-nico-sub text-nico-navy font-extrabold ring-1 ring-nico-navy/15'
        : 'nico-btn-soft bg-nico-main/55 hover:bg-nico-main text-nico-navy/90 font-bold border border-nico-navy/10'
    }`;

  return (
    <nav
      aria-label="モバイルメニュー"
      className="lg:hidden border-t border-nico-navy/10 bg-nico-base/95"
    >
      <div className="flex items-center gap-1.5 overflow-x-auto px-2.5 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <button
          type="button"
          onClick={onSelectArchives}
          className={pillClass(isArchivesActive)}
          aria-current={isArchivesActive ? 'page' : undefined}
        >
          <span className="nico-emoji" aria-hidden="true">🎬</span>
          <span>アーカイブ解析所</span>
        </button>

        <button
          type="button"
          onClick={onSelectIchiniko}
          className={pillClass(isIchinikoActive)}
          aria-current={isIchinikoActive ? 'page' : undefined}
        >
          <span className="nico-emoji" aria-hidden="true">✨</span>
          <span>今日のいちニコ</span>
        </button>

        <button
          type="button"
          onClick={onSelectBookmarks}
          className={pillClass(isBookmarksActive)}
          aria-current={isBookmarksActive ? 'page' : undefined}
        >
          <img
            src="/lottie/nicosuko_bookmark_on_picture.png"
            alt=""
            aria-hidden="true"
            className="nico-emoji w-4 h-4 object-contain shrink-0 select-none pointer-events-none"
          />
          <span>マイ切り抜き</span>
          {bookmarkCount > 0 && (
            <span className="font-mono tabular-nums text-[10px] bg-nico-base/80 text-nico-navy px-1.5 py-0.2 rounded-full">
              {bookmarkCount}
            </span>
          )}
        </button>

        <span
          className="h-4 w-px bg-nico-navy/15 shrink-0 mx-0.5"
          aria-hidden="true"
        />

        <Link href="/settings" className={pillClass(false)}>
          <span className="nico-emoji" aria-hidden="true">⚙️</span>
          <span>設定</span>
        </Link>

        <button
          type="button"
          onClick={onOpenSyncModal}
          className={pillClass(false)}
        >
          <span className="nico-emoji" aria-hidden="true">☁️</span>
          <span>マルチ端末連携</span>
          {isSynced && (
            <span className="text-[9px] font-extrabold bg-nico-teal/15 text-nico-teal px-1.5 py-0.2 rounded-full">
              連携中
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onOpenContact}
          className={pillClass(false)}
        >
          <span className="nico-emoji" aria-hidden="true">✉️</span>
          <span>お問い合わせ</span>
        </button>

        <button
          type="button"
          onClick={onOpenCredit}
          className={pillClass(false)}
        >
          <span className="nico-emoji" aria-hidden="true">📜</span>
          <span>クレジット</span>
        </button>

        {isLocal && (
          <Link href="/admin" className={pillClass(false)}>
            <span className="nico-emoji" aria-hidden="true">🛠️</span>
            <span>データ管理</span>
          </Link>
        )}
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
      {/* PC（lg以上）：文字が省略されない最小幅（max-content）で左端に固定表示 */}
      <aside className="hidden lg:block sticky top-16 self-start">
        <div className="nico-panel bg-nico-base border border-nico-navy/15 rounded-xl p-1.5 shadow-xs">
          <NavContent {...props} />
        </div>
      </aside>

      {/* スマホ・タブレット（lg未満）：左上≡ボタンから全項目を縦一覧でも開けるドロワー */}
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
          <div className="relative z-10 w-60 max-w-[80vw] h-full bg-nico-base border-r border-nico-navy/15 shadow-xl p-3 flex flex-col gap-3 overflow-y-auto">
            <div className="flex items-center justify-between border-b border-nico-navy/10 pb-2.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="nico-emoji text-lg shrink-0" aria-hidden="true">⚡</span>
                <span className="font-heading font-normal text-sm text-nico-navy whitespace-nowrap">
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
