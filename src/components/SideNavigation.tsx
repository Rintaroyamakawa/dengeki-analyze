'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import BrandLogoMark from '@/components/BrandLogoMark';
import type { ExplorerSection, NotificationSubTab } from '@/lib/viewState';

export type NavigationSharedProps = {
  activeSection: ExplorerSection;
  notificationTab: NotificationSubTab;
  unreadAnnouncementCount: number;
  isBookmarksSelected: boolean;
  bookmarkCount: number;
  isLocal: boolean;
  isSynced: boolean;
  lastUpdatedTime: string;
  onSelectArchives: () => void;
  onSelectNotifications: (tab?: NotificationSubTab) => void;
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
  notificationTab,
  unreadAnnouncementCount,
  isBookmarksSelected,
  bookmarkCount,
  isLocal,
  isSynced,
  lastUpdatedTime,
  onSelectArchives,
  onSelectNotifications,
  onSelectBookmarks,
  onOpenSyncModal,
  onOpenContact,
  onOpenCredit,
  onAfterNavigate,
}: NavigationSharedProps & {
  onAfterNavigate?: () => void;
}) {
  const isArchivesActive = activeSection === 'archives' && !isBookmarksSelected;
  const isNotificationsActive = activeSection === 'notifications';
  const isAnnouncementsActive =
    isNotificationsActive && notificationTab === 'announcements';
  const isIchinikoActive =
    isNotificationsActive && notificationTab === 'ichiniko';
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
                    : 'rounded-md dark:bg-[#F8F2E4]/95 dark:p-[2px]'
                }`}
              />
            </span>
            <span>アーカイブ解析所</span>
          </span>
        </button>

        <div className="space-y-1">
          <button
            type="button"
            onClick={() => {
              onSelectNotifications();
              onAfterNavigate?.();
            }}
            className={itemClass(isNotificationsActive)}
            aria-current={isNotificationsActive ? 'page' : undefined}
          >
            <span className="flex items-center gap-2 whitespace-nowrap">
              {isNotificationsActive && (
                <span className="nico-nav-cursor" aria-hidden="true">
                  ▶
                </span>
              )}
              <span className={mainIconSlotClass} aria-hidden="true">
                <span className="w-8 h-8 rounded-lg bg-nico-main/80 border border-nico-navy/15 flex items-center justify-center text-nico-navy transition-transform duration-200 group-hover:scale-110">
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
                    <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                    <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                  </svg>
                </span>
              </span>
              <span>通知</span>
            </span>
            {unreadAnnouncementCount > 0 && (
              <span className="font-mono tabular-nums text-[10px] font-extrabold bg-nico-coral text-nico-navy px-1.5 py-0.5 rounded-full shrink-0">
                {unreadAnnouncementCount}
              </span>
            )}
          </button>

          <div className="ml-4 pl-2 border-l-2 border-nico-navy/15 space-y-1">
            <button
              type="button"
              onClick={() => {
                onSelectNotifications('announcements');
                onAfterNavigate?.();
              }}
              className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-[11px] whitespace-nowrap cursor-pointer text-left transition-colors ${
                isAnnouncementsActive
                  ? 'bg-nico-sub/70 text-nico-navy font-extrabold ring-1 ring-nico-navy/15'
                  : 'text-nico-navy/80 hover:bg-nico-main/70 hover:text-nico-navy font-bold'
              }`}
              aria-current={isAnnouncementsActive ? 'page' : undefined}
            >
              <span className="flex items-center gap-1.5 whitespace-nowrap">
                <span className="nico-emoji text-xs" aria-hidden="true">📢</span>
                <span>おしらせ</span>
              </span>
              {unreadAnnouncementCount > 0 && (
                <span className="font-mono tabular-nums text-[9px] font-extrabold bg-nico-coral text-nico-navy px-1.5 py-0.5 rounded-full shrink-0">
                  NEW
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                onSelectNotifications('ichiniko');
                onAfterNavigate?.();
              }}
              className={`group w-full flex items-center justify-between gap-2 px-2 py-1 rounded-lg text-[11px] whitespace-nowrap cursor-pointer text-left transition-colors ${
                isIchinikoActive
                  ? 'bg-nico-sub/70 text-nico-navy font-extrabold ring-1 ring-nico-navy/15'
                  : 'text-nico-navy/80 hover:bg-nico-main/70 hover:text-nico-navy font-bold'
              }`}
              aria-current={isIchinikoActive ? 'page' : undefined}
            >
              <span className="flex items-center gap-1.5 whitespace-nowrap">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/logo/ichiniko-mark.png?v=4"
                  alt=""
                  aria-hidden="true"
                  className={`nico-emoji w-5 h-5 object-contain shrink-0 select-none pointer-events-none ${
                    isIchinikoActive
                      ? ''
                      : 'rounded-sm dark:bg-[#F8F2E4]/95 dark:p-[1px]'
                  }`}
                />
                <span>今日のいちニコ</span>
              </span>
            </button>
          </div>
        </div>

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
                className={mainIconImgClass}
              />
            </span>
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
 * スマホ・タブレット（lg未満）向け：YouTube / X 風の画面下固定ボトムナビゲーションバー。
 * 片手操作で親指が届く範囲に主要4タブ（解析所・いちニコ・切り抜き・設定）を配置。
 */
export function MobileBottomNavigation({
  activeSection,
  unreadAnnouncementCount,
  isBookmarksSelected,
  bookmarkCount,
  onSelectArchives,
  onSelectNotifications,
  onSelectBookmarks,
}: Pick<
  NavigationSharedProps,
  | 'activeSection'
  | 'unreadAnnouncementCount'
  | 'isBookmarksSelected'
  | 'bookmarkCount'
  | 'onSelectArchives'
  | 'onSelectNotifications'
  | 'onSelectBookmarks'
>) {
  const isArchivesActive = activeSection === 'archives' && !isBookmarksSelected;
  const isNotificationsActive = activeSection === 'notifications';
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
          onClick={() => onSelectNotifications()}
          className={tabClass(isNotificationsActive)}
          aria-current={isNotificationsActive ? 'page' : undefined}
        >
          <span
            className={`relative w-10 h-6 rounded-full flex items-center justify-center transition-colors ${
              isNotificationsActive ? 'bg-nico-sub text-nico-navy' : ''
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
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
              <path d="M13.73 21a2 2 0 0 1-3.46 0" />
            </svg>
            {unreadAnnouncementCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-nico-coral text-nico-navy font-mono tabular-nums text-[9px] font-extrabold flex items-center justify-center leading-none shadow-xs">
                {unreadAnnouncementCount > 9 ? '9+' : unreadAnnouncementCount}
              </span>
            )}
          </span>
          <span>通知</span>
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
          <span>切り抜き</span>
        </button>

        <Link href="/settings" className={tabClass(false)}>
          <span className="w-10 h-6 rounded-full flex items-center justify-center">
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
