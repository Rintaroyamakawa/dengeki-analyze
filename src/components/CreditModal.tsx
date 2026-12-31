'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import BrandLogoMark from '@/components/BrandLogoMark';
import ThanksEasterEggModal from '@/components/ThanksEasterEggModal';

type CreditModalProps = {
  isOpen: boolean;
  onClose: () => void;
};

const CREATOR_LINKS = [
  {
    icon: '🎬',
    isEmoji: true,
    label: 'ニコPONくりっぷ（YouTube）',
    sub: '@ニコPONくりっぷ',
    href: 'https://www.youtube.com/@%E3%83%8B%E3%82%B3PON%E3%81%8F%E3%82%8A%E3%81%A3%E3%81%B7',
  },
  {
    icon: '🌐',
    isEmoji: true,
    label: 'プロフィール（Chiact）',
    sub: 'chiact.net/profile/rin_yamakawa',
    href: 'https://chiact.net/profile/rin_yamakawa',
  },
  {
    icon: '𝕏',
    isEmoji: false,
    label: 'X（旧Twitter）',
    sub: '@Rin_Yamakawa_',
    href: 'https://x.com/Rin_Yamakawa_',
  },
  {
    icon: '🎨',
    isEmoji: true,
    label: 'pixiv',
    sub: 'pixiv.net/users/85264486',
    href: 'https://pixiv.net/users/85264486',
  },
];

export default function CreditModal({ isOpen, onClose }: CreditModalProps) {
  const [logoTapCount, setLogoTapCount] = useState(0);
  const [isThanksOpen, setIsThanksOpen] = useState(false);
  const logoTapTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isThanksOpen) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isThanksOpen, onClose]);

  useEffect(() => {
    return () => {
      if (logoTapTimerRef.current !== null) {
        window.clearTimeout(logoTapTimerRef.current);
      }
    };
  }, []);

  const handleSecretLogoTap = () => {
    if (logoTapTimerRef.current !== null) {
      window.clearTimeout(logoTapTimerRef.current);
    }
    const next = logoTapCount + 1;
    if (next >= 3) {
      setLogoTapCount(0);
      setIsThanksOpen(true);
      return;
    }
    setLogoTapCount(next);
    logoTapTimerRef.current = window.setTimeout(() => {
      setLogoTapCount(0);
    }, 2000);
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-nico-navy/55 backdrop-blur-xs p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="credit-modal-title"
    >
      <div
        className="w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-2xl bg-nico-base border border-nico-navy/15 shadow-2xl p-5 sm:p-6 space-y-4 text-nico-navy"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-nico-navy/15 pb-3">
          <div className="flex items-center gap-2">
            <span className="nico-emoji text-lg" aria-hidden="true">📜</span>
            <h2
              id="credit-modal-title"
              className="font-heading font-normal text-base sm:text-lg text-nico-navy"
            >
              クレジット・このサイトについて
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="text-xs font-bold px-2.5 py-1 rounded-lg border border-nico-navy/15 text-nico-navy hover:bg-nico-main/60 cursor-pointer"
          >
            ✕ 閉じる
          </button>
        </div>

        <section className="space-y-1.5">
          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={handleSecretLogoTap}
              aria-label="ニコすこ！ロゴ"
              className="shrink-0 mt-0.5 rounded-xl cursor-pointer active:scale-90 transition-transform focus:outline-none"
            >
              <BrandLogoMark variant="detail" className="w-12 h-12" />
            </button>
            <div className="space-y-1.5 min-w-0 flex-1">
              <h3 className="text-xs font-extrabold text-nico-navy inline-flex items-center gap-1">
                <span>ニコすこ！について</span>
              </h3>
              <p className="text-xs text-nico-navy/75 leading-relaxed">
                「ニコすこ！｜電撃ニコ 見どころアーカイブ解析所」は、電撃ニコ（ぽけぶい）さんの配信アーカイブの見どころ・タイムスタンプをまとめた
                <strong className="text-nico-navy">非公式ファンサイト</strong>
                です。ご本人様および所属・関係各社様とは一切関係ありません。
              </p>
            </div>
          </div>
          <a
            href="https://www.youtube.com/@DengekiNico"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#D44E32] hover:underline pt-0.5"
          >
            <span>▶ 電撃ニコ 公式 YouTube チャンネル</span>
            <span aria-hidden="true">↗</span>
          </a>
        </section>

        <section className="space-y-2 border-t border-nico-navy/10 pt-3.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-extrabold text-nico-navy inline-flex items-center gap-1">
              <span className="nico-emoji" aria-hidden="true">🛠️</span>
              <span>制作・運営</span>
            </h3>
            <span className="text-xs font-bold text-nico-navy">山川 リン</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {CREATOR_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2.5 p-2.5 rounded-xl border border-nico-navy/15 bg-nico-main/40 hover:bg-nico-main/80 hover:border-nico-sub transition-colors group"
              >
                <span
                  className={`${item.isEmoji ? 'nico-emoji ' : ''}text-base shrink-0 w-6 text-center`}
                  aria-hidden="true"
                >
                  {item.icon}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-extrabold text-nico-navy group-hover:text-[#D44E32] truncate">
                    {item.label}
                  </div>
                  <div className="text-[10px] text-nico-navy/60 truncate font-mono">
                    {item.sub}
                  </div>
                </div>
                <span className="text-[11px] text-nico-navy/50 group-hover:text-[#D44E32] shrink-0">
                  ↗
                </span>
              </a>
            ))}
          </div>
        </section>

        <section className="space-y-1.5 border-t border-nico-navy/10 pt-3.5">
          <h3 className="text-xs font-extrabold text-nico-navy inline-flex items-center gap-1">
            <span className="nico-emoji" aria-hidden="true">💻</span>
            <span>開発環境・AI 活用</span>
          </h3>
          <p className="text-xs text-nico-navy/75 leading-relaxed">
            本サイトのプログラム開発には <strong className="text-nico-navy">Gemini Pro</strong> を使用しています。
          </p>
          <p className="text-[11px] text-nico-navy/60">
            主な技術構成：Next.js / TypeScript / Firebase / Vercel / YouTube Data API
          </p>
          <p className="text-[11px] text-nico-navy/60">
            フォント：けいふぉんと！（Apache 2.0）・DotGothic16 / Geist / Noto Sans JP（SIL OFL 1.1）
          </p>
        </section>

        <section className="space-y-1.5 border-t border-nico-navy/10 pt-3.5">
          <h3 className="text-xs font-extrabold text-nico-navy inline-flex items-center gap-1">
            <span className="nico-emoji" aria-hidden="true">🔒</span>
            <span>規約・プライバシー・YouTube API について</span>
          </h3>
          <p className="text-[11px] text-nico-navy/75 leading-relaxed">
            本サイトは YouTube API サービスを利用しています。ご利用により{' '}
            <a
              href="https://www.youtube.com/t/terms"
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold text-nico-teal hover:underline"
            >
              YouTube 利用規約 ↗
            </a>
            に同意したものとみなされます（
            <a
              href="https://policies.google.com/privacy"
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold text-nico-teal hover:underline"
            >
              Google プライバシーポリシー ↗
            </a>
            ）。権利者様・コメント投稿者様からの削除依頼はお問い合わせから速やかに対応いたします。
          </p>
          <Link
            href="/privacy"
            onClick={onClose}
            className="inline-flex items-center gap-1 text-xs font-bold text-nico-teal hover:underline"
          >
            <span>利用規約・プライバシーポリシー全文を見る</span>
            <span aria-hidden="true">→</span>
          </Link>
        </section>

        <section className="space-y-1 border-t border-nico-navy/10 pt-3.5">
          <h3 className="text-xs font-extrabold text-nico-navy inline-flex items-center gap-1">
            <span className="nico-emoji" aria-hidden="true">🙏</span>
            <span>Special Thanks</span>
          </h3>
          <p className="text-xs text-nico-navy/75 leading-relaxed">
            配信アーカイブにタイムスタンプをコメント・共有してくださっている視聴者のみなさまに心より感謝申し上げます。
          </p>
        </section>

        <div className="flex items-center justify-between pt-1">
          <button
            type="button"
            onClick={() => setIsThanksOpen(true)}
            aria-label="ひみつ"
            className="text-[11px] text-nico-navy/15 hover:text-nico-sub transition-colors cursor-pointer px-1 py-0.5 select-none"
          >
            ⚡
          </button>
          <button
            type="button"
            onClick={onClose}
            className="text-xs sm:text-sm font-bold px-4 py-2 rounded-xl border border-nico-navy/20 text-nico-navy hover:bg-nico-main/50 cursor-pointer"
          >
            閉じる
          </button>
        </div>
      </div>

      <ThanksEasterEggModal
        isOpen={isThanksOpen}
        onClose={() => setIsThanksOpen(false)}
      />
    </div>
  );
}
