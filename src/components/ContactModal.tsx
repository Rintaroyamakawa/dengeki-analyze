'use client';

import { useState, useCallback, useRef } from 'react';
import { useModalA11y } from '@/lib/useModalA11y';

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
  const [website, setWebsite] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorText, setErrorText] = useState('');
  const [sentSuccess, setSentSuccess] = useState(false);

  const modalRef = useRef<HTMLDivElement | null>(null);

  const handleClose = useCallback(() => {
    setErrorText('');
    setSentSuccess(false);
    onClose();
  }, [onClose]);

  useModalA11y(isOpen, modalRef, handleClose);

  if (!isOpen) return null;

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
          website,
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
      role="dialog"
      aria-modal="true"
      aria-labelledby="contact-modal-title"
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        className="w-full max-w-lg rounded-2xl bg-nico-base border border-nico-navy/15 shadow-2xl p-5 sm:p-6 space-y-4 text-nico-navy focus:outline-none animate-fadeIn"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-nico-navy/15 pb-3">
          <div className="flex items-center gap-2">
            <span className="nico-emoji text-lg" aria-hidden="true">✉️</span>
            <h2
              id="contact-modal-title"
              className="font-heading font-normal text-base sm:text-lg text-nico-navy"
            >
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
            <div className="nico-emoji text-3xl" aria-hidden="true">✅</div>
            <div className="text-base font-extrabold text-nico-navy">
              お問い合わせを送信しました！
            </div>
            <p className="text-xs sm:text-sm text-nico-navy/75 leading-relaxed">
              ご報告・ご要望ありがとうございます。運営の Gmail 宛に送信されました。
            </p>
            <button
              type="button"
              onClick={handleClose}
              className="nico-btn-cta text-xs sm:text-sm font-extrabold bg-nico-coral hover:bg-nico-coral/95 text-nico-navy px-5 py-2.5 rounded-xl cursor-pointer"
            >
              画面に戻る
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <p className="text-xs text-nico-navy/75 leading-relaxed">
              現在ベータ版として公開中です。サイトの不具合・表示崩れ・機能の要望などがあればこちらから気軽に送信できます。
            </p>
            <input
              type="text"
              name="website"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              className="hidden"
            />

            <div className="space-y-1.5">
              <label className="block text-xs font-extrabold text-nico-navy">
                お問い合わせ種別
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'bug', icon: '🐛', label: '不具合・バグ' },
                  { id: 'request', icon: '💡', label: '機能要望' },
                  { id: 'other', icon: '💬', label: 'その他' },
                ].map((item) => {
                  const active = category === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setCategory(item.id as ContactCategory)}
                      className={`py-2 px-2 rounded-xl border text-xs font-extrabold cursor-pointer inline-flex items-center justify-center gap-1 ${
                        active
                          ? 'nico-btn-sub bg-nico-sub text-nico-navy border-nico-navy/25'
                          : 'nico-btn-soft bg-nico-base text-nico-navy border-nico-navy/20 hover:bg-nico-main/50'
                      }`}
                    >
                      <span className="nico-emoji" aria-hidden="true">{item.icon}</span>
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="contact-name" className="block text-xs font-bold text-nico-navy">
                  お名前（任意）
                </label>
                <input
                  id="contact-name"
                  name="contactName"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="例：匿名エレメイト"
                  maxLength={50}
                  className="w-full rounded-xl border border-nico-navy/25 bg-nico-base text-nico-navy px-3 py-2 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-nico-sub"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="contact-email" className="block text-xs font-bold text-nico-navy">
                  返信用メールアドレス（任意）
                </label>
                <input
                  id="contact-email"
                  name="contactEmail"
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
              <label htmlFor="contact-message" className="block text-xs font-extrabold text-nico-navy">
                内容 <span className="text-nico-teal">*</span>
              </label>
              <textarea
                id="contact-message"
                name="contactMessage"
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
                <span className="nico-emoji mr-1" aria-hidden="true">⚠️</span>
                {errorText}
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
                className="nico-btn-cta text-xs sm:text-sm font-extrabold bg-nico-coral hover:bg-nico-coral/95 disabled:opacity-50 text-nico-navy px-5 py-2 rounded-xl cursor-pointer"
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