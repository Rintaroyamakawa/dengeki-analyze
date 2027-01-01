import type { Metadata } from 'next';
import Link from 'next/link';
import BrandLogoMark from '@/components/BrandLogoMark';
import SiteBackgroundDecor from '@/components/SiteBackgroundDecor';

export const metadata: Metadata = {
  title: '利用規約・プライバシーポリシー',
  description:
    'ニコすこ！｜電撃ニコ 見どころアーカイブ解析所の利用規約・免責事項・プライバシーポリシー・YouTube API サービスに関する記載です。',
  alternates: {
    canonical: 'https://dengeki-analyze-bn51.vercel.app/privacy',
  },
  robots: {
    index: false,
    follow: true,
  },
  openGraph: {
    title: '利用規約・プライバシーポリシー｜ニコすこ！⚡',
    url: 'https://dengeki-analyze-bn51.vercel.app/privacy',
  },
};

const EXTERNAL_SERVICES = [
  {
    name: 'YouTube / Google（YouTube API サービス・埋め込みプレイヤー）',
    purpose:
      '公開配信アーカイブの動画再生、サムネイル表示、公開メタデータおよび公開コメントの取得、Google アカウント連携ログイン',
    policyUrl: 'https://policies.google.com/privacy',
    policyLabel: 'Google プライバシーポリシー',
  },
  {
    name: 'Google Firebase（Authentication / Cloud Firestore）',
    purpose:
      '任意のマルチ端末連携（認証・ニコすこ！スタンプ・サイト設定のクラウド同期）および任意の Web Push 通知購読情報の管理',
    policyUrl: 'https://firebase.google.com/support/privacy',
    policyLabel: 'Firebase プライバシー情報',
  },
  {
    name: 'Vercel',
    purpose: '本サイトのホスティングおよびアクセス配信',
    policyUrl: 'https://vercel.com/legal/privacy-policy',
    policyLabel: 'Vercel Privacy Policy',
  },
  {
    name: 'Resend',
    purpose: 'お問い合わせフォームから送信されたメッセージのメール配信処理',
    policyUrl: 'https://resend.com/legal/privacy-policy',
    policyLabel: 'Resend Privacy Policy',
  },
];

export default function PrivacyPage() {
  return (
    <main className="nico-page-bg relative min-h-screen bg-nico-base text-nico-navy font-sans pb-16">
      <SiteBackgroundDecor />
      <header className="nico-header bg-nico-base/95 backdrop-blur-xs border-b-2 border-nico-sub sticky top-0 z-30 shadow-xs">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <BrandLogoMark variant="compact" className="w-7 h-7 sm:w-8 sm:h-8" />
            <h1 className="font-heading font-normal text-base sm:text-lg tracking-wide text-nico-navy truncate">
              利用規約・プライバシーポリシー
            </h1>
          </div>

          <Link
            href="/"
            className="nico-btn-sub text-xs font-extrabold bg-nico-sub hover:bg-nico-sub/90 text-nico-navy border border-nico-navy/15 px-3.5 py-1.5 rounded-full shrink-0 transition-colors"
          >
            ← トップへ戻る
          </Link>
        </div>
      </header>

      <div className="relative z-10 max-w-4xl mx-auto px-4 pt-6 space-y-5">
        <p className="text-xs text-nico-navy/75 leading-relaxed">
          「ニコすこ！｜電撃ニコ 見どころアーカイブ解析所」（以下「本サイト」）をご利用いただくにあたっての利用規約・免責事項・プライバシーポリシーを定めています。本サイトをご利用になった場合、以下の内容に同意いただいたものとみなします。
        </p>

        {/* 1. 非公式ファンサイト・免責事項 */}
        <section className="bg-nico-main/50 border border-nico-navy/15 rounded-xl p-4 sm:p-5 space-y-2.5">
          <h2 className="text-sm sm:text-base font-extrabold text-nico-navy flex items-center gap-1.5">
            <span className="nico-emoji" aria-hidden="true">📜</span>
            <span>1. 非公式ファンサイトとしての位置づけ・免責事項</span>
          </h2>
          <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-nico-navy/80 leading-relaxed">
            <li>
              本サイトは、電撃ニコ（ぽけぶい）さんの公開配信アーカイブの見どころを一覧・検索しやすくまとめた
              <strong className="text-nico-navy">個人運営の非営利・非公式ファンサイト</strong>
              です。ご本人様、所属事務所様、および関係各社様とは一切関係ありません。
            </li>
            <li>
              本サイト上で引用・表示している動画、サムネイル、タイトル、コメント等の著作権・肖像権その他の権利は、すべて各権利者様に帰属します。
            </li>
            <li>
              メンバー限定配信・非公開動画・限定公開動画は対象外とし、公開配信アーカイブのみを扱っています。
            </li>
            <li>
              権利者様、またはコメント投稿者様ご本人より掲載内容（タイムスタンプ出典・投稿者名等を含む）の削除・非表示・修正のご連絡をいただいた場合は、確認のうえ速やかに対応いたします。
            </li>
            <li>
              本サイトに掲載されている自動集計データ（タイムスタンプ・盛り上がり推移等）の正確性・完全性・継続性について保証するものではなく、本サイトの利用によって生じた損害について運営者は責任を負いかねます。
            </li>
            <li>
              本サイトは現在ベータ版として試験公開中であり、機能・デザイン・集計仕様を予告なく変更または停止する場合があります。
            </li>
          </ul>
        </section>

        {/* 2. YouTube API サービスに関する必須記載 */}
        <section className="bg-nico-main/50 border border-nico-navy/15 rounded-xl p-4 sm:p-5 space-y-2.5">
          <h2 className="text-sm sm:text-base font-extrabold text-nico-navy flex items-center gap-1.5">
            <span className="nico-emoji" aria-hidden="true">▶️</span>
            <span>2. YouTube API サービスに関する記載</span>
          </h2>
          <div className="space-y-2 text-xs sm:text-sm text-nico-navy/80 leading-relaxed">
            <p>
              本サイトは、公開配信アーカイブのメタデータおよび公開コメントの取得、ならびに動画再生のために
              <strong className="text-nico-navy"> YouTube API サービス</strong>
              および公式 YouTube 埋め込みプレイヤーを利用しています。
            </p>
            <p>
              本サイトをご利用いただくことにより、利用者は{' '}
              <a
                href="https://www.youtube.com/t/terms"
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-nico-teal underline hover:opacity-80"
              >
                YouTube 利用規約（YouTube Terms of Service）↗
              </a>{' '}
              に同意したものとみなされます。
            </p>
            <p>
              Google によるデータの取り扱いについては、{' '}
              <a
                href="https://policies.google.com/privacy"
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-nico-teal underline hover:opacity-80"
              >
                Google プライバシーポリシー ↗
              </a>{' '}
              をご確認ください。
            </p>
            <p>
              Google アカウント連携のアクセス権限は、いつでも{' '}
              <a
                href="https://security.google.com/settings/security/permissions"
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-nico-teal underline hover:opacity-80"
              >
                Google セキュリティ設定ページ ↗
              </a>{' '}
              から取り消すことができます。
            </p>
          </div>
        </section>

        {/* 3. 取り扱う情報と利用目的・削除方法 */}
        <section className="bg-nico-main/50 border border-nico-navy/15 rounded-xl p-4 sm:p-5 space-y-2.5">
          <h2 className="text-sm sm:text-base font-extrabold text-nico-navy flex items-center gap-1.5">
            <span className="nico-emoji" aria-hidden="true">🔒</span>
            <span>3. 取り扱う情報・利用目的・削除方法</span>
          </h2>
          <div className="space-y-2.5 text-xs sm:text-sm text-nico-navy/80 leading-relaxed">
            <div>
              <h3 className="font-extrabold text-nico-navy">
                （1）ブラウザ内保存（localStorage 等・ログイン不要）
              </h3>
              <p className="mt-0.5">
                UIスタイル、ライト／ダーク外観、色覚サポート、ニコすこ！スタンプ、フォルダ設定などを、ご利用の端末ブラウザ内に保存します。これらの情報はログインしない限り外部サーバーへ送信されず、ブラウザのサイトデータ削除または設定画面のリセットからいつでも消去できます。
              </p>
            </div>

            <div>
              <h3 className="font-extrabold text-nico-navy">
                （2）マルチ端末連携（任意・Google ログイン / ニックネーム＋パスワード）
              </h3>
              <p className="mt-0.5">
                複数端末でデータを同期したい場合に限り、任意のアカウント連携を利用できます。連携時は Firebase Authentication / Cloud Firestore に、ユーザー識別子（UID）、表示名（ニックネーム）、同期対象のニコすこ！スタンプおよびサイト設定を保存します。連携解除（ログアウト）はいつでも可能で、クラウド上のアカウント・保存データの完全削除をご希望の場合はお問い合わせ窓口よりご連絡ください。
              </p>
            </div>

            <div>
              <h3 className="font-extrabold text-nico-navy">
                （3）Web Push 通知（任意・「今日のいちニコ」通知）
              </h3>
              <p className="mt-0.5">
                通知機能をオンにしてブラウザで許可した場合に限り、通知配信に必要な Push 購読情報（エンドポイントURL、公開暗号鍵、希望通知時刻、ブラウザ種別 User-Agent、連携中は UID）を保存し、「今日のいちニコ」通知の配信のみに利用します。設定ページの通知スイッチをオフにするか、ブラウザの通知権限をオフにすることでいつでも配信を停止できます。
              </p>
            </div>

            <div>
              <h3 className="font-extrabold text-nico-navy">
                （4）お問い合わせフォーム
              </h3>
              <p className="mt-0.5">
                お問い合わせ時に任意でご入力いただいたお名前、返信先メールアドレス、お問い合わせ内容は、ご返信および本サイトの不具合修正・運営改善の目的にのみ利用し、法令に基づく場合を除き第三者へ提供しません。
              </p>
            </div>
          </div>
        </section>

        {/* 4. 外部送信（利用している外部サービス） */}
        <section className="bg-nico-main/50 border border-nico-navy/15 rounded-xl p-4 sm:p-5 space-y-2.5">
          <h2 className="text-sm sm:text-base font-extrabold text-nico-navy flex items-center gap-1.5">
            <span className="nico-emoji" aria-hidden="true">🌐</span>
            <span>4. 外部サービスへの情報送信について</span>
          </h2>
          <p className="text-xs text-nico-navy/75">
            本サイトでは、動画再生・データ同期・ホスティング等のために以下の外部サービスを利用しています。
          </p>
          <div className="divide-y divide-nico-navy/10 bg-nico-base border border-nico-navy/15 rounded-lg overflow-hidden">
            {EXTERNAL_SERVICES.map((svc) => (
              <div key={svc.name} className="p-3 space-y-1 text-xs">
                <div className="font-extrabold text-nico-navy">{svc.name}</div>
                <p className="text-nico-navy/75 leading-relaxed">{svc.purpose}</p>
                <a
                  href={svc.policyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block font-bold text-nico-teal hover:underline"
                >
                  {svc.policyLabel} ↗
                </a>
              </div>
            ))}
          </div>
        </section>

        {/* 5. フォント・素材ライセンス表記 */}
        <section className="bg-nico-main/50 border border-nico-navy/15 rounded-xl p-4 sm:p-5 space-y-2">
          <h2 className="text-sm sm:text-base font-extrabold text-nico-navy flex items-center gap-1.5">
            <span className="nico-emoji" aria-hidden="true">🔤</span>
            <span>5. 使用フォント・素材ライセンス</span>
          </h2>
          <ul className="list-disc pl-5 space-y-1 text-xs text-nico-navy/80">
            <li>けいふぉんと！（すもももじ様 / Apache License 2.0）</li>
            <li>DotGothic16（Fontworks Inc. / SIL Open Font License 1.1）</li>
            <li>Geist / Geist Mono（Vercel / SIL Open Font License 1.1）</li>
            <li>Noto Sans JP（Google / SIL Open Font License 1.1）</li>
            <li>
              効果音：
              <a
                href="https://soundeffect-lab.info/"
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-nico-teal hover:underline"
              >
                効果音ラボ ↗
              </a>
              （効果音ラボ利用規約に基づき使用）
            </li>
          </ul>
        </section>

        {/* 6. 改定・お問い合わせ窓口 */}
        <section className="bg-nico-main/50 border border-nico-navy/15 rounded-xl p-4 sm:p-5 space-y-2">
          <h2 className="text-sm sm:text-base font-extrabold text-nico-navy flex items-center gap-1.5">
            <span className="nico-emoji" aria-hidden="true">✉️</span>
            <span>6. 改定・お問い合わせ窓口</span>
          </h2>
          <p className="text-xs sm:text-sm text-nico-navy/80 leading-relaxed">
            本ポリシーは必要に応じて予告なく改定することがあります。権利者様からの削除・非表示のご要請、データ削除のご依頼、その他本サイトに関するお問い合わせは、すべて本サイト内（
            <Link href="/" className="font-bold text-nico-teal underline hover:opacity-80">
              トップページ
            </Link>
            左メニュー）の「お問い合わせ」フォームよりご連絡ください。
          </p>
          <p className="text-[11px] font-mono text-nico-navy/55 pt-1">
            制定日：2026年12月31日 ／ 運営：山川 リン
          </p>
        </section>

        <div className="pt-2 flex justify-center">
          <Link
            href="/"
            className="nico-btn-cta inline-flex items-center gap-1.5 bg-nico-coral hover:bg-nico-coral/95 text-nico-navy font-extrabold text-xs sm:text-sm px-6 py-2.5 rounded-xl transition-colors"
          >
            ← ニコすこ！トップへ戻る
          </Link>
        </div>
      </div>
    </main>
  );
}
