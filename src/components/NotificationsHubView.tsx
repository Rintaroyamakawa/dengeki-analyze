'use client';

import Link from 'next/link';
import AnnouncementsView from '@/components/AnnouncementsView';
import IchinikoView from '@/components/IchinikoView';
import type { AnnouncementItem, IchinikoPlayPayload } from '@/types/archive';
import type { NotificationSubTab } from '@/lib/viewState';

type NotificationsHubViewProps = {
  activeTab: NotificationSubTab;
  onChangeTab: (tab: NotificationSubTab) => void;
  announcements: AnnouncementItem[];
  announcementsLoading: boolean;
  unreadAnnouncementIdSet: Set<string>;
  unreadAnnouncementCount: number;
  onOpenArchive?: (videoId: string, title?: string) => void;
  onPlayTimestamp?: (payload: IchinikoPlayPayload) => void;
  bookmarkedClipIds?: string[];
  onToggleBookmark?: (payload: IchinikoPlayPayload) => void;
  autoPlayToday?: boolean;
  onAutoPlayHandled?: () => void;
};

export default function NotificationsHubView({
  activeTab,
  onChangeTab,
  announcements,
  announcementsLoading,
  unreadAnnouncementIdSet,
  unreadAnnouncementCount,
  onOpenArchive,
  onPlayTimestamp,
  bookmarkedClipIds,
  onToggleBookmark,
  autoPlayToday,
  onAutoPlayHandled,
}: NotificationsHubViewProps) {
  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="nico-panel bg-nico-base border border-nico-navy/15 rounded-xl p-2.5 sm:p-3 shadow-xs flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="通知カテゴリ"
          className="inline-flex items-center gap-1.5 bg-nico-main/60 border border-nico-navy/10 p-1 rounded-xl"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'announcements'}
            onClick={() => onChangeTab('announcements')}
            className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              activeTab === 'announcements'
                ? 'nico-btn-sub bg-nico-sub text-nico-navy ring-1 ring-nico-navy/15 shadow-xs'
                : 'text-nico-navy/75 hover:text-nico-navy hover:bg-nico-base/70'
            }`}
          >
            <span className="nico-emoji" aria-hidden="true">📢</span>
            <span>おしらせ</span>
            {unreadAnnouncementCount > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-nico-coral text-nico-navy font-mono tabular-nums text-[10px] font-extrabold inline-flex items-center justify-center leading-none">
                {unreadAnnouncementCount}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'ichiniko'}
            onClick={() => onChangeTab('ichiniko')}
            className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              activeTab === 'ichiniko'
                ? 'nico-btn-sub bg-nico-sub text-nico-navy ring-1 ring-nico-navy/15 shadow-xs'
                : 'text-nico-navy/75 hover:text-nico-navy hover:bg-nico-base/70'
            }`}
          >
            <span className="nico-emoji" aria-hidden="true">✨</span>
            <span>今日のいちニコ</span>
          </button>
        </div>

        <Link
          href="/settings?tab=ichiniko"
          className="nico-btn-soft text-[11px] sm:text-xs font-bold bg-nico-main/60 hover:bg-nico-main text-nico-navy border border-nico-navy/15 px-3 py-1.5 rounded-lg inline-flex items-center gap-1 transition-colors"
        >
          <span className="nico-emoji" aria-hidden="true">🔔</span>
          <span>通知のON/OFF設定</span>
        </Link>
      </div>

      {activeTab === 'announcements' ? (
        <AnnouncementsView
          announcements={announcements}
          loading={announcementsLoading}
          unreadIdSet={unreadAnnouncementIdSet}
        />
      ) : (
        <IchinikoView
          onOpenArchive={onOpenArchive}
          onPlayTimestamp={onPlayTimestamp}
          bookmarkedClipIds={bookmarkedClipIds}
          onToggleBookmark={onToggleBookmark}
          autoPlayToday={autoPlayToday}
          onAutoPlayHandled={onAutoPlayHandled}
        />
      )}
    </div>
  );
}
