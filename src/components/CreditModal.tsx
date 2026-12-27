'use client';

type CreditModalProps = {
  isOpen: boolean;
  onClose: () => void;
};

const CREATOR_LINKS = [
  {
    icon: '🎬',
    label: 'ニコPONくりっぷ⚡（YouTube）',
    sub: '@ニコPONくりっぷ',
    href: 'https://www.youtube.com/@%E3%83%8B%E3%82%B3PON%E3%81%8F%E3%82%8A%E3%81%A3%E3%81%B7',
  },
  {
    icon: '🌐',
    label: 'プロフィール（Chiact）',
    sub: 'chiact.net/profile/rin_yamakawa',
    href: 'https://chiact.net/profile/rin_yamakawa',
  },
  {
    icon: '𝕏',
    label: 'X（旧Twitter）',
    sub: '@Rin_Yamakawa_',
    href: 'https://x.com/Rin_Yamakawa_',
  },
  {
    icon: '🎨',
    label: 'pixiv',
    sub: 'pixiv.net/users/85264486',
    href: 'https://pixiv.net/users/85264486',
  },
];

export default function CreditModal({ isOpen, onClose }: CreditModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-2xl bg-white border border-slate-200 shadow-2xl p-5 sm:p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <span className="text-lg">📜</span>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
              クレジット・このサイトについて
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="text-xs font-bold px-2.5 py-1 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            ✕ 閉じる
          </button>
        </div>

        <section className="space-y-1.5">
          <h3 className="text-xs font-extrabold text-slate-800">
            ⚡ ニコすこ！について
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            「ニコすこ！｜電撃ニコ 見どころアーカイブ解析所」は、電撃ニコ（ぽけぶい）さんの配信アーカイブの見どころ・タイムスタンプをまとめた
            <strong className="text-slate-800">非公式ファンサイト</strong>
            です。ご本人様および所属・関係各社様とは一切関係ありません。
          </p>
          <a
            href="https://www.youtube.com/@DengekiNico"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:underline pt-0.5"
          >
            <span>▶ 電撃ニコ 公式 YouTube チャンネル</span>
            <span aria-hidden="true">↗</span>
          </a>
        </section>

        <section className="space-y-2 border-t border-slate-100 pt-3.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-extrabold text-slate-800">
              🛠️ 制作・運営
            </h3>
            <span className="text-xs font-bold text-slate-700">山川 リン</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {CREATOR_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2.5 p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-blue-50/70 hover:border-blue-300 transition-colors group"
              >
                <span className="text-base shrink-0 w-6 text-center">
                  {item.icon}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-extrabold text-slate-800 group-hover:text-blue-700 truncate">
                    {item.label}
                  </div>
                  <div className="text-[10px] text-slate-500 truncate font-mono">
                    {item.sub}
                  </div>
                </div>
                <span className="text-[11px] text-slate-400 group-hover:text-blue-600 shrink-0">
                  ↗
                </span>
              </a>
            ))}
          </div>
        </section>

        <section className="space-y-1.5 border-t border-slate-100 pt-3.5">
          <h3 className="text-xs font-extrabold text-slate-800">
            💻 開発環境・AI 活用
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            本サイトのプログラム開発には <strong className="text-slate-800">Gemini Pro</strong> を使用しています。
          </p>
          <p className="text-[11px] text-slate-500">
            主な技術構成：Next.js / TypeScript / Firebase / Vercel / YouTube Data API
          </p>
        </section>

        <section className="space-y-1 border-t border-slate-100 pt-3.5">
          <h3 className="text-xs font-extrabold text-slate-800">
            🙏 Special Thanks
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            配信アーカイブにタイムスタンプをコメント・共有してくださっている視聴者のみなさまに心より感謝申し上げます。
          </p>
        </section>

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="text-xs sm:text-sm font-bold px-4 py-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}
