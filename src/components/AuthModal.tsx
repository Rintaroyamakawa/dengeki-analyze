'use client';

import { useState, useEffect } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, googleProvider, isFirebaseConfigured } from '../lib/firebase';
import {
  formatUserDisplayLabel,
  nicknameToVirtualEmail,
} from '../lib/nicknameAuth';

type AuthModalProps = {
  isOpen: boolean;
  onClose: () => void;
};

type AuthMethod = 'nickname' | 'email';

export default function AuthModal({ isOpen, onClose }: AuthModalProps) {
  const [currentUser, setCurrentUser] = useState<User | null>(
    () => auth?.currentUser ?? null
  );
  const [method, setMethod] = useState<AuthMethod>('nickname');
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [nickname, setNickname] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!auth) return;
    return onAuthStateChanged(auth, (u) => setCurrentUser(u));
  }, []);

  if (!isOpen) return null;

  const formatAuthError = (code?: string, activeMethod: AuthMethod = method) => {
    const isNick = activeMethod === 'nickname';
    switch (code) {
      case 'auth/invalid-email':
        return isNick
          ? 'ニックネームの形式が正しくありません。'
          : 'メールアドレスの形式が正しくありません。';
      case 'auth/user-not-found':
      case 'auth/wrong-password':
      case 'auth/invalid-credential':
        return isNick
          ? 'ニックネームまたはパスワードが一致しません。'
          : 'メールアドレスまたはパスワードが一致しません。';
      case 'auth/email-already-in-use':
        return isNick
          ? 'このニックネームは既に使われています。別の名前をお試しください（ご自身のものなら「ログイン」をお選びください）。'
          : 'このメールアドレスは既に登録されています。「ログイン」をお試しください。';
      case 'auth/weak-password':
        return 'パスワードは6文字以上で入力してください。';
      case 'auth/popup-closed-by-user':
        return '連携画面が閉じられました。';
      default:
        return '連携に失敗しました。時間をおいて再度お試しください。';
    }
  };

  const handleGoogleLogin = async () => {
    if (!auth || !googleProvider) return;
    setLoading(true);
    setErrorMsg('');
    try {
      await signInWithPopup(auth, googleProvider);
      onClose();
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : undefined;
      setErrorMsg(formatAuthError(code, 'email'));
    } finally {
      setLoading(false);
    }
  };

  const handleCredentialSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth) return;

    const trimmedNickname = nickname.trim();
    const trimmedEmail = email.trim();

    if (method === 'nickname' && trimmedNickname.length < 2) {
      setErrorMsg('ニックネームは2文字以上で入力してください。');
      return;
    }

    setLoading(true);
    setErrorMsg('');
    try {
      const targetEmail =
        method === 'nickname'
          ? nicknameToVirtualEmail(trimmedNickname)
          : trimmedEmail;

      if (mode === 'login') {
        const cred = await signInWithEmailAndPassword(auth, targetEmail, password);
        if (method === 'nickname' && !cred.user.displayName && trimmedNickname) {
          await updateProfile(cred.user, { displayName: trimmedNickname }).catch(
            console.error
          );
        }
      } else {
        const cred = await createUserWithEmailAndPassword(
          auth,
          targetEmail,
          password
        );
        if (method === 'nickname' && trimmedNickname) {
          await updateProfile(cred.user, { displayName: trimmedNickname }).catch(
            console.error
          );
        }
      }
      setNickname('');
      setEmail('');
      setPassword('');
      onClose();
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : undefined;
      setErrorMsg(formatAuthError(code, method));
    } finally {
      setLoading(false);
    }
  };

  const handleDisconnect = async () => {
    if (!auth) return;
    setLoading(true);
    setErrorMsg('');
    try {
      await signOut(auth);
      onClose();
    } catch (err) {
      console.error('連携解除エラー:', err);
      setErrorMsg('連携解除に失敗しました。');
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
        className="bg-nico-base rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-nico-navy/15 text-nico-navy max-h-[92dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-nico-navy/15 bg-nico-main/45">
          <div className="flex items-center gap-2">
            <span className="nico-emoji text-lg" aria-hidden="true">
              ☁️
            </span>
            <h3 className="font-heading font-normal text-sm sm:text-base text-nico-navy">
              マルチ端末連携（任意）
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
          {currentUser ? (
            <div className="space-y-4">
              <div className="bg-nico-teal/10 border border-nico-teal/30 rounded-xl p-4 space-y-1.5">
                <div className="text-[11px] font-bold text-nico-teal">
                  現在マルチ端末連携中です
                </div>
                <div className="text-sm font-extrabold text-nico-navy break-all">
                  {formatUserDisplayLabel(currentUser)}
                </div>
                <p className="text-[11px] text-nico-navy/70 leading-relaxed pt-1">
                  同じ連携方法で別の端末（PC・スマホ）から入ると、マイ切り抜き・UIスタイル・通知時刻が自動で揃います。
                </p>
              </div>

              {errorMsg && (
                <div className="bg-nico-teal/10 border border-nico-teal/35 text-nico-navy text-xs font-bold p-3 rounded-lg">
                  {errorMsg}
                </div>
              )}

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="nico-btn-soft text-xs font-bold px-4 py-2 rounded-xl border border-nico-navy/20 text-nico-navy bg-nico-base hover:bg-nico-main/50 cursor-pointer"
                >
                  閉じる
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleDisconnect}
                  className="nico-btn-sub text-xs font-extrabold px-4 py-2 rounded-xl bg-nico-sub hover:bg-nico-sub/90 text-nico-navy disabled:opacity-50 cursor-pointer"
                >
                  {loading ? '処理中...' : '連携を解除（ログアウト）'}
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="bg-nico-main/55 border border-nico-navy/10 rounded-xl p-3 text-xs text-nico-navy/80 leading-relaxed">
                <strong>連携しなくても全機能使えます</strong>（通知・切り抜き・着せ替えはこのブラウザに保存）。PCとスマホでデータを揃えたいときだけご利用ください。
              </div>

              {!isFirebaseConfigured ? (
                <div className="bg-nico-main/70 border border-nico-sub text-nico-navy text-xs p-3 rounded-lg">
                  Firebase の環境変数がまだ設定されていません。`.env.local` に設定するとマルチ端末連携が有効になります。
                </div>
              ) : (
                <>
                  {errorMsg && (
                    <div className="bg-nico-teal/10 border border-nico-teal/35 text-nico-navy text-xs font-bold p-3 rounded-lg">
                      {errorMsg}
                    </div>
                  )}

                  {/* メイン：ニックネーム＋パスワード（メアド不要） */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-nico-navy">
                        {method === 'nickname'
                          ? 'ニックネーム＋パスワード（メアド不要）'
                          : 'メールアドレス＋パスワード'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setMethod((prev) =>
                            prev === 'nickname' ? 'email' : 'nickname'
                          );
                          setErrorMsg('');
                        }}
                        className="text-[11px] font-bold text-nico-teal hover:underline cursor-pointer shrink-0"
                      >
                        {method === 'nickname'
                          ? 'メアドの方はこちら'
                          : 'ニックネームへ戻す'}
                      </button>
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
                            ? 'bg-nico-sub text-nico-navy font-extrabold shadow-xs'
                            : 'text-nico-navy/65 hover:text-nico-navy'
                        }`}
                      >
                        連携する（ログイン）
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMode('signup');
                          setErrorMsg('');
                        }}
                        className={`py-1.5 rounded-md transition-colors cursor-pointer ${
                          mode === 'signup'
                            ? 'bg-nico-sub text-nico-navy font-extrabold shadow-xs'
                            : 'text-nico-navy/65 hover:text-nico-navy'
                        }`}
                      >
                        はじめて作成
                      </button>
                    </div>

                    <form onSubmit={handleCredentialSubmit} className="space-y-3">
                      {method === 'nickname' ? (
                        <div>
                          <label
                            htmlFor="nico-auth-nickname"
                            className="block text-[11px] font-bold text-nico-navy mb-1"
                          >
                            ニックネーム（2〜24文字・日本語OK）
                          </label>
                          <input
                            id="nico-auth-nickname"
                            name="username"
                            type="text"
                            autoComplete="username"
                            required
                            minLength={2}
                            maxLength={24}
                            value={nickname}
                            onChange={(e) => setNickname(e.target.value)}
                            placeholder="例：エレメイト01"
                            className="w-full border border-nico-navy/25 bg-nico-base text-nico-navy rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-nico-sub"
                          />
                        </div>
                      ) : (
                        <div>
                          <label
                            htmlFor="nico-auth-email"
                            className="block text-[11px] font-bold text-nico-navy mb-1"
                          >
                            メールアドレス
                          </label>
                          <input
                            id="nico-auth-email"
                            name="email"
                            type="email"
                            autoComplete="email"
                            required
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="example@gmail.com"
                            className="w-full border border-nico-navy/25 bg-nico-base text-nico-navy rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-nico-sub"
                          />
                        </div>
                      )}

                      <div>
                        <label
                          htmlFor="nico-auth-password"
                          className="block text-[11px] font-bold text-nico-navy mb-1"
                        >
                          パスワード（6文字以上）
                        </label>
                        <input
                          id="nico-auth-password"
                          name="password"
                          type="password"
                          autoComplete={
                            mode === 'signup' ? 'new-password' : 'current-password'
                          }
                          required
                          minLength={6}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="••••••"
                          className="w-full border border-nico-navy/25 bg-nico-base text-nico-navy rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-nico-sub"
                        />
                        {method === 'nickname' && (
                          <p className="text-[10px] text-nico-navy/60 mt-1 leading-relaxed">
                            ※他サイトとは別の専用パスワードにしてください（メアド不要のため忘れた場合の再発行不可／ブラウザの自動保存推奨）。
                          </p>
                        )}
                      </div>

                      <button
                        type="submit"
                        disabled={loading}
                        className="nico-btn-cta w-full bg-nico-coral hover:bg-nico-coral/95 text-nico-navy font-extrabold text-xs sm:text-sm py-2.5 rounded-xl disabled:opacity-50 cursor-pointer"
                      >
                        {loading
                          ? '処理中...'
                          : mode === 'login'
                          ? 'このアカウントで連携する'
                          : '新しく作成して連携を開始'}
                      </button>
                    </form>
                  </div>

                  <div className="flex items-center gap-3 text-[11px] text-nico-navy/50">
                    <span className="h-[1px] flex-1 bg-nico-navy/15" />
                    <span>または Google で連携</span>
                    <span className="h-[1px] flex-1 bg-nico-navy/15" />
                  </div>

                  <div className="space-y-1.5">
                    <button
                      type="button"
                      disabled={loading}
                      onClick={handleGoogleLogin}
                      className="nico-btn-soft w-full flex items-center justify-center gap-2.5 bg-nico-base hover:bg-nico-main/40 text-nico-navy font-bold text-xs sm:text-sm py-2.5 px-4 border border-nico-navy/25 rounded-xl disabled:opacity-50 cursor-pointer"
                    >
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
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
                      <span>Google アカウントで連携</span>
                    </button>
                    <p className="text-[10px] text-nico-navy/60 text-center">
                      ※Googleのパスワードは当サイトへ共有されません。機種変更時の復元も安心です。
                    </p>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
