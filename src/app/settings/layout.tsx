import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'サイト設定',
  description: 'ニコすこ！の表示テーマ・色覚サポート・通知・アーカイブ表示設定ページです。',
  robots: {
    index: false,
    follow: true,
  },
};

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
