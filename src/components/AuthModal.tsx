'use client';

import { useState } from 'react';
import {
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
} from 'firebase/auth';
import { auth, googleProvider, isFirebaseConfigured } from '../lib/firebase';

type AuthModalProps = {
  isOpen: boolean;
  onClose: () => void;
};

export default function AuthModal({ isOpen, onClose }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!isOpen) return null;

  const formatAuthError = (code?: string) => {
    switch (code) {
      case 'auth/invalid-email':
        return 'メールアドレスの形式が正しくありません。';
      case 'auth/user-not-found':
      case 'auth/wrong-password':
      case 'auth/invalid-credential':
        return 'メールアドレスまたはパスワードが一致しません。';
      case 'auth/email-already-in-use':
        return 'このメールアドレスは既に登録されています。「ログイン」タブをお試しください。';
      case 'auth/weak-password':
        return 'パスワードは6文字以上で入力してください。';
      case 'auth/popup-closed-by-user':
        return 'ログイン画面が閉じられました。';
      default:
        return 'ログインに失敗しました。時間をおいて再度お試しください。';
    }
  };

  const handleGoogleLogin = async () => {
    if (!auth || !googleProvider) return;
    setLoading(true);
    setErrorMsg('');
    try {
      await signInWithPopup(auth, googleProvider);
      onClose();
    } catch (err: any) {
      setErrorMsg(formatAuthError(err?.code));
    } finally {
      setLoading(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth) return;
    setLoading(true);
    setErrorMsg('');
    try {
      if (mode === 'login') {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      } else {
        await createUserWithEmailAndPassword(auth, email.trim(), password);
      }
      setEmail('');
      setPassword('');
      onClose();
    } catch (err: any) {
      setErrorMsg(formatAuthError(err?.code));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-nico-navy/55 backdrop-blur-xs flex items-center justify-center z-50 p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-nico-base rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-nico-navy/15 text-nico-navy"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-nico-navy/15 bg-nico-main/45">
          <div className="flex items-center gap-2">
            <span className="text-lg">☁️</span>
            <h3 className="font-heading font-normal text-sm sm:text-base text-nico-navy">
              マイ切り抜きポイントのクラウド同期
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-nico-navy/60 hover:text-nico-navy text-lg font-bold px-2 py-0.5 rounded cursor-pointer"
            aria-label="閉じる"
          >
            ✕
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs text-nico-navy/75 leading-relaxed">
            Googleアカウントまたはメールアドレスでログインすると、<strong>スマホとPCの切り抜きポイントが自動で統一</strong>されます（今この端末で保存しているデータも自動で引き継がれます）。
          </p>

          {!isFirebaseConfigured ? (
            <div className="bg-nico-main/70 border border-nico-sub text-nico-navy text-xs p-3 rounded-lg">
              ⚠️ Firebase の環境変数がまだ設定されていません。`.env.local` に設定するとログイン機能が有効になります。
            </div>
          ) : (
            <>
              {errorMsg && (
                <div className="bg-nico-teal/10 border border-nico-teal/35 text-nico-navy text-xs font-bold p-3 rounded-lg">
                  ⚠️ {errorMsg}
                </div>
              )}

              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleLogin}
                className="w-full flex items-center justify-center gap-2.5 bg-nico-base hover:bg-nico-main/40 text-nico-navy font-bold text-xs sm:text-sm py-2.5 px-4 border border-nico-navy/25 rounded-xl shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.1.74-2.51 1.18-4.22 1.18-3.24 0-5.99-2.19-6.97-5.13H1.02v3.14C3.05 21.2 7.24 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.03 14.04c-.25-.74-.39-1.54-.39-2.36 0-.82.14-1.62.39-2.36V6.18H1.02C.37 7.47 0 8.92 0 10.46v2.44c0 1.54.37 2.99 1.02 4.28l4.01-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.8 0 3.41.62 4.68 1.82l3.51-3.51C18.07 1.19 15.3 0 12 0 7.24 0 3.05 2.8 1.02 6.82l4.01 3.14c.98-2.94 3.73-5.21 6.97-5.21Z"
                  />
                </svg>
                <span>Google アカウントで続ける</span>
              </button>

              <div className="flex items-center gap-3 text-[11px] text-nico-navy/50">
                <span className="h-[1px] flex-1 bg-nico-navy/15" />
                <span>またはメールアドレスで</span>
                <span className="h-[1px] flex-1 bg-nico-navy/15" />
              </div>

              <div className="grid grid-cols-2 bg-nico-main/55 p-1 rounded-lg text-xs font-bold">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setErrorMsg('');
                  }}
                  className={`py-1.5 rounded-md transition-colors cursor-pointer ${
                    mode === 'login'
                      ? 'bg-nico-base text-nico-navy shadow-xs'
                      : 'text-nico-navy/65 hover:text-nico-navy'
                  }`}
                >
                  ログイン
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setErrorMsg('');
                  }}
                  className={`py-1.5 rounded-md transition-colors cursor-pointer ${
                    mode === 'signup'
                      ? 'bg-nico-base text-nico-navy shadow-xs'
                      : 'text-nico-navy/65 hover:text-nico-navy'
                  }`}
                >
                  新規登録
                </button>
              </div>

              <form onSubmit={handleEmailSubmit} className="space-y-3">
                <div>
                  <label className="block text-[11px] font-bold text-nico-navy mb-1">
                    メールアドレス
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="example@gmail.com"
                    className="w-full border border-nico-navy/25 bg-nico-base text-nico-navy rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-nico-coral"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-nico-navy mb-1">
                    パスワード（6文字以上）
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••"
                    className="w-full border border-nico-navy/25 bg-nico-base text-nico-navy rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-nico-coral"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-nico-coral hover:bg-nico-coral/90 text-nico-navy font-extrabold text-xs sm:text-sm py-2.5 rounded-xl transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {loading
                    ? '処理中...'
                    : mode === 'login'
                    ? 'メールアドレスでログイン'
                    : '新規登録して同期を開始'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}