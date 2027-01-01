import { notFound } from 'next/navigation';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'ローカル管理ダッシュボード | ニコすこ！',
  robots: {
    index: false,
    follow: false,
  },
};

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // 本番ホスティング（Vercel）では /admin 画面自体を 404 で非公開にする（ローカル開発時は利用可能）
  if (
    process.env.ALLOW_ADMIN_WRITE !== 'true' &&
    process.env.VERCEL === '1'
  ) {
    notFound();
  }

  return <>{children}</>;
}
