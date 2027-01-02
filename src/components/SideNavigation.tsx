'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import BrandLogoMark from '@/components/BrandLogoMark';
import type { ExplorerSection } from '@/lib/viewState';

export type NavigationSharedProps = {
  activeSection: ExplorerSection;
  unreadAnnouncementCount: number;
  isBookmarksSelected: boolean;
  bookmarkCount: number;
  isLocal: boolean;
  isSynced: boolean;
  lastUpdatedTime?: string;
  onSelectArchives: () => void;
  onSelectDigest: () => void;
  onSelectRanking: () => void;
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
  unreadAnnouncementCount,
  isBookmarksSelected,
  bookmarkCount,
  isLocal,
  isSynced,
  onSelectArchives,
  onSelectDigest,
  onSelectRanking,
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
  const isDigestActive = activeSection === 'digest';
  const isRankingActive = activeSection === 'ranking';
  const isIchinikoActive = activeSection === 'ichiniko';
  const isBookmarksActive = activeSection === 'archives' && isBookmarksSelected;

  const itemClass = (active: boolean) =>
    `group relative hover:z-10 w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs whitespace-nowrap cursor-pointer text-left ${
      active
        ? 'nico-btn-sub bg-nico-sub text-nico-navy font-extrabold ring-1 ring-nico-navy/15'
        : 'text-nico-navy/85 hover:bg-nico-main/70 hover:text-nico-navy font-bold transition-colors'
    }`;

  const mainIconSlotClass =
    'nico-emoji relative w-9 h-9 shrink-0 flex items-center justify-center overflow-visible';

  // 36px枠の中に48px原寸で配置し、通常時0.75倍→ホバー時1.0倍（原寸）にすることで
  // 存在感を出しつつGPU拡大によるぼやけ・画質低下を防ぎ、くっきり拡大する
  const mainIconImgClass =
    'w-12 h-12 max-w-none object-contain select-none pointer-events-none scale-[0.75] transition-transform duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:scale-100 motion-reduce:transition-none motion-reduce:group-hover:scale-[0.75]';

  return (
    <nav aria-label="サイトメニュー" className="space-y-2.5">
      <div className="space-y-1.5">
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
          <span className="flex items-center gap-2 whitespace-nowrap">
            {isArchivesActive && (
              <span className="nico-nav-cursor" aria-hidden="true">
                ▶
              </span>
            )}
            <span className={mainIconSlotClass} aria-hidden="true">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={
                  isArchivesActive
                    ? '/logo/analytics-mark-active.png'
                    : '/logo/analytics-mark.png'
                }
                alt=""
                aria-hidden="true"
                className={`${mainIconImgClass} ${
                  isArchivesActive
                    ? ''
                    : 'rounded-lg dark:bg-[#F8F2E4]/90 dark:p-[2px]'
                }`}
              />
            </span>
            <span>アーカイブ解析所</span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            onSelectDigest();
            onAfterNavigate?.();
          }}
          className={itemClass(isDigestActive)}
          aria-current={isDigestActive ? 'page' : undefined}
        >
          <span className="flex items-center gap-2 whitespace-nowrap">
            {isDigestActive && (
              <span className="nico-nav-cursor" aria-hidden="true">
                ▶
              </span>
            )}
            <span className={mainIconSlotClass} aria-hidden="true">
              <span
                className={`w-8 h-8 rounded-lg flex items-center justify-center transition-transform duration-200 group-hover:scale-110 ${
                  isDigestActive
                    ? 'bg-nico-navy/12 text-nico-navy'
                    : 'bg-nico-sub/85 text-nico-navy border border-nico-navy/15'
                }`}
              >
                <svg
                  className="w-4 h-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" fill="currentColor" />
                </svg>
              </span>
            </span>
            <span>3分ダイジェスト</span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            onSelectRanking();
            onAfterNavigate?.();
          }}
          className={itemClass(isRankingActive)}
          aria-current={isRankingActive ? 'page' : undefined}
        >
          <span className="flex items-center gap-2 whitespace-nowrap">
            {isRankingActive && (
              <span className="nico-nav-cursor" aria-hidden="true">
                ▶
              </span>
            )}
            <span className={mainIconSlotClass} aria-hidden="true">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logo/ranking-mark.png"
                alt=""
                aria-hidden="true"
                className={`${mainIconImgClass} ${
                  isRankingActive
                    ? ''
                    : 'rounded-lg dark:bg-[#F8F2E4]/90 dark:p-[2px]'
                }`}
              />
            </span>
            <span>人気TOP10</span>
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
          <span className="flex items-center gap-2 whitespace-nowrap">
            {isIchinikoActive && (
              <span className="nico-nav-cursor" aria-hidden="true">
                ▶
              </span>
            )}
            <span className={mainIconSlotClass} aria-hidden="true">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logo/ichiniko-mark.png?v=4"
                alt=""
                aria-hidden="true"
                className={`${mainIconImgClass} ${
                  isIchinikoActive
                    ? ''
                    : 'rounded-lg dark:bg-[#F8F2E4]/90 dark:p-[2px]'
                }`}
              />
            </span>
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
          <span className="flex items-center gap-2 whitespace-nowrap">
            {isBookmarksActive && (
              <span className="nico-nav-cursor" aria-hidden="true">
                ▶
              </span>
            )}
            <span className={mainIconSlotClass} aria-hidden="true">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/lottie/nicosuko_bookmark_on_picture.png"
                alt=""
                aria-hidden="true"
                className={`${mainIconImgClass} ${
                  isBookmarksActive
                    ? ''
                    : 'rounded-lg dark:bg-[#F8F2E4]/90 dark:p-[2px]'
                }`}
              />
            </span>
            <span>ニコすこ！スタンプ</span>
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
          className="w-full flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg text-xs font-bold text-nico-navy/85 hover:bg-nico-main/70 hover:text-nico-navy whitespace-nowrap transition-colors"
        >
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            <span className="nico-emoji shrink-0" aria-hidden="true">⚙️</span>
            <span>設定</span>
          </span>
          {unreadAnnouncementCount > 0 && (
            <span className="font-mono text-[9px] font-extrabold bg-nico-coral text-nico-navy px-1.5 py-0.5 rounded-full shrink-0">
              NEW
            </span>
          )}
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
            <span className="text-[9px] font-extrabold bg-nico-teal/15 text-nico-teal border border-nico-teal/35 px-1.5 py-0.5 rounded-full shrink-0">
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

        <Link
          href="/privacy"
          onClick={() => onAfterNavigate?.()}
          className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-bold text-nico-navy/85 hover:bg-nico-main/70 hover:text-nico-navy whitespace-nowrap transition-colors"
        >
          <span className="nico-emoji shrink-0" aria-hidden="true">🔒</span>
          <span>規約・ポリシー</span>
        </Link>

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
    </nav>
  );
}

/**
 * スマホ・タブレット（lg未満）向け：YouTube / X 風の画面下固定ボトムナビゲーションバー。
 * 片手操作で親指が届く範囲に主要4タブ（解析所・いちニコ・スタンプ・設定）を配置。
 */
export function MobileBottomNavigation({
  activeSection,
  unreadAnnouncementCount,
  isBookmarksSelected,
  bookmarkCount,
  onSelectArchives,
  onSelectRanking,
  onSelectIchiniko,
  onSelectBookmarks,
}: Pick<
  NavigationSharedProps,
  | 'activeSection'
  | 'unreadAnnouncementCount'
  | 'isBookmarksSelected'
  | 'bookmarkCount'
  | 'onSelectArchives'
  | 'onSelectRanking'
  | 'onSelectIchiniko'
  | 'onSelectBookmarks'
>) {
  const isArchivesActive = activeSection === 'archives' && !isBookmarksSelected;
  const isRankingActive = activeSection === 'ranking';
  const isIchinikoActive = activeSection === 'ichiniko';
  const isBookmarksActive = activeSection === 'archives' && isBookmarksSelected;

  const tabClass = (active: boolean) =>
    `flex-1 flex flex-col items-center justify-center gap-0.5 py-2 px-1 text-[10px] leading-tight transition-colors cursor-pointer relative ${
      active
        ? 'text-nico-navy font-extrabold'
        : 'text-nico-navy/60 hover:text-nico-navy font-bold'
    }`;

  return (
    <nav
      aria-label="モバイル下部メニュー"
      className="nico-bottom-nav lg:hidden fixed bottom-0 inset-x-0 z-30 bg-nico-base/95 backdrop-blur-sm border-t border-nico-navy/15 shadow-[0_-4px_16px_rgba(53,44,78,0.08)] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="flex items-stretch max-w-lg mx-auto">
        <button
          type="button"
          onClick={onSelectArchives}
          className={tabClass(isArchivesActive)}
          aria-current={isArchivesActive ? 'page' : undefined}
        >
          <span
            className={`w-10 h-6 rounded-full flex items-center justify-center transition-colors ${
              isArchivesActive ? 'bg-nico-sub text-nico-navy' : ''
            }`}
          >
            <svg
              className="w-4 h-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="2" y="4" width="20" height="16" rx="2" />
              <polygon points="10 9 15 12 10 15 10 9" fill="currentColor" />
            </svg>
          </span>
          <span>解析所</span>
        </button>

        <button
          type="button"
          onClick={onSelectRanking}
          className={tabClass(isRankingActive)}
          aria-current={isRankingActive ? 'page' : undefined}
        >
          <span
            className={`w-10 h-6 rounded-full flex items-center justify-center transition-colors ${
              isRankingActive ? 'bg-nico-sub text-nico-navy' : ''
            }`}
          >
            <svg
              className="w-4 h-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
              <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
              <path d="M4 22h16" />
              <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
              <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
              <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
            </svg>
          </span>
          <span>TOP10</span>
        </button>

        <button
          type="button"
          onClick={onSelectIchiniko}
          className={tabClass(isIchinikoActive)}
          aria-current={isIchinikoActive ? 'page' : undefined}
        >
          <span
            className={`w-10 h-6 rounded-full flex items-center justify-center transition-colors ${
              isIchinikoActive ? 'bg-nico-sub text-nico-navy' : ''
            }`}
          >
            <svg
              className="w-4 h-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
            </svg>
          </span>
          <span>いちニコ</span>
        </button>

        <button
          type="button"
          onClick={onSelectBookmarks}
          className={tabClass(isBookmarksActive)}
          aria-current={isBookmarksActive ? 'page' : undefined}
        >
          <span
            className={`relative w-10 h-6 rounded-full flex items-center justify-center transition-colors ${
              isBookmarksActive ? 'bg-nico-sub text-nico-navy' : ''
            }`}
          >
            <svg
              className="w-4 h-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
            </svg>
            {bookmarkCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-nico-navy text-nico-sub font-mono tabular-nums text-[9px] font-extrabold flex items-center justify-center leading-none shadow-xs">
                {bookmarkCount > 99 ? '99+' : bookmarkCount}
              </span>
            )}
          </span>
          <span>スタンプ</span>
        </button>

        <Link href="/settings" className={tabClass(false)}>
          <span className="relative w-10 h-6 rounded-full flex items-center justify-center">
            <svg
              className="w-4 h-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
            {unreadAnnouncementCount > 0 && (
              <span className="absolute top-0 right-1.5 w-2 h-2 rounded-full bg-nico-coral ring-2 ring-nico-base" />
            )}
          </span>
          <span>設定</span>
        </Link>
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
      <aside className="hidden lg:block sticky top-[88px] self-start">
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
                <BrandLogoMark variant="compact" className="w-6 h-6" />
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
