'use client';

import { useState } from 'react';

type ContactModalProps = {
  isOpen: boolean;
  onClose: () => void;
};

type ContactCategory = 'bug' | 'request' | 'other';

export default function ContactModal({ isOpen, onClose }: ContactModalProps) {
  const [category, setCategory] = useState<ContactCategory>('bug');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorText, setErrorText] = useState('');
  const [sentSuccess, setSentSuccess] = useState(false);

  if (!isOpen) return null;

  const handleClose = () => {
    setErrorText('');
    setSentSuccess(false);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim()) {
      setErrorText('お問い合わせ内容を入力してください。');
      return;
    }

    setSubmitting(true);
    setErrorText('');

    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          name,
          email,
          message,
          pageUrl: typeof window !== 'undefined' ? window.location.href : '',
          userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
        }),
      });

      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setErrorText(data.error || '送信に失敗しました。');
        return;
      }

      setSentSuccess(true);
      setMessage('');
    } catch {
      setErrorText('通信エラーが発生しました。ネットワーク接続を確認してください。');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-nico-navy/55 backdrop-blur-xs p-4"
      onClick={handleClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-nico-base border border-nico-navy/15 shadow-2xl p-5 sm:p-6 space-y-4 text-nico-navy"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-nico-navy/15 pb-3">
          <div className="flex items-center gap-2">
            <span className="text-lg">✉️</span>
            <h2 className="font-heading font-normal text-base sm:text-lg text-nico-navy">
              お問い合わせ・バグ報告
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="閉じる"
            className="text-xs font-bold px-2.5 py-1 rounded-lg border border-nico-navy/15 text-nico-navy hover:bg-nico-main/60 cursor-pointer"
          >
            ✕ 閉じる
          </button>
        </div>

        {sentSuccess ? (
          <div className="py-6 text-center space-y-4">
            <div className="text-3xl">✅</div>
            <div className="text-base font-extrabold text-nico-navy">
              お問い合わせを送信しました！
            </div>
            <p className="text-xs sm:text-sm text-nico-navy/75 leading-relaxed">
              ご報告・ご要望ありがとうございます。運営の Gmail 宛に送信されました。
            </p>
            <button
              type="button"
              onClick={handleClose}
              className="text-xs sm:text-sm font-extrabold bg-nico-coral hover:bg-nico-coral/90 text-nico-navy px-5 py-2.5 rounded-xl transition-colors cursor-pointer"
            >
              画面に戻る
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <p className="text-xs text-nico-navy/75 leading-relaxed">
              サイトの不具合・表示崩れ・機能の要望などがあればこちらから送信できます。
            </p>

            <div className="space-y-1.5">
              <label className="block text-xs font-extrabold text-nico-navy">
                お問い合わせ種別
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'bug', label: '🐛 不具合・バグ' },
                  { id: 'request', label: '💡 機能要望' },
                  { id: 'other', label: '💬 その他' },
                ].map((item) => {
                  const active = category === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setCategory(item.id as ContactCategory)}
                      className={`py-2 px-2 rounded-xl border text-xs font-extrabold transition-colors cursor-pointer ${
                        active
                          ? 'bg-nico-sub text-nico-navy border-nico-navy/25 shadow-xs'
                          : 'bg-nico-base text-nico-navy border-nico-navy/20 hover:bg-nico-main/50'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-bold text-nico-navy">
                  お名前（任意）
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="例：匿名エレメイト"
                  maxLength={50}
                  className="w-full rounded-xl border border-nico-navy/25 bg-nico-base text-nico-navy px-3 py-2 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-nico-sub"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-nico-navy">
                  返信用メールアドレス（任意）
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="返信が必要な場合のみ"
                  maxLength={120}
                  className="w-full rounded-xl border border-nico-navy/25 bg-nico-base text-nico-navy px-3 py-2 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-nico-sub"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-extrabold text-nico-navy">
                内容 <span className="text-nico-teal">*</span>
              </label>
              <textarea
                required
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="起きた状況やページ名、追加してほしい機能などを自由にご記入ください"
                maxLength={4000}
                className="w-full rounded-xl border border-nico-navy/25 bg-nico-base text-nico-navy px-3 py-2 text-xs sm:text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-nico-sub"
              />
            </div>

            {errorText && (
              <div className="rounded-xl border border-nico-teal/35 bg-nico-teal/10 px-3 py-2 text-xs font-bold text-nico-navy">
                ⚠️ {errorText}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={handleClose}
                className="text-xs sm:text-sm font-bold px-4 py-2 rounded-xl border border-nico-navy/20 text-nico-navy hover:bg-nico-main/50 cursor-pointer"
              >
                キャンセル
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="text-xs sm:text-sm font-extrabold bg-nico-coral hover:bg-nico-coral/90 disabled:opacity-50 text-nico-navy px-5 py-2 rounded-xl transition-colors cursor-pointer"
              >
                {submitting ? '送信中...' : '送信する'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}