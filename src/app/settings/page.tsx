'use client';

import { useState, useEffect, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';

type SiteSettings = {
  defaultSortOrder: 'newest' | 'oldest' | 'timestamps';
  defaultShowTsLine: boolean;
  defaultShowChatLine: boolean;
  showIchinikoCard: boolean;
};

const DEFAULT_SITE_SETTINGS: SiteSettings = {
  defaultSortOrder: 'newest',
  defaultShowTsLine: true,
  defaultShowChatLine: true,
  showIchinikoCard: true,
};

const SITE_SETTINGS_STORAGE_KEY = 'nicosuko_site_settings_v1';

function SettingsPageContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const initialTab = searchParams.get('tab') === 'ichiniko' ? 'ichiniko' : 'archive';

  const [activeTab, setActiveTab] = useState<'archive' | 'ichiniko'>(initialTab);
  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [savedNotice, setSavedNotice] = useState<string>('');

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam === 'ichiniko' || tabParam === 'archive') {
      setActiveTab(tabParam);
    }
  }, [searchParams]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const raw = localStorage.getItem(SITE_SETTINGS_STORAGE_KEY);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as Partial<SiteSettings>;
      setSettings({
        ...DEFAULT_SITE_SETTINGS,
        ...parsed,
      });
    } catch (e) {
      console.error('サイト設定の読み込みに失敗しました:', e);
    }
  }, []);

  const showSavedFeedback = (text = '設定を保存しました') => {
    setSavedNotice(text);
    window.setTimeout(() => {
      setSavedNotice((prev) => (prev === text ? '' : prev));
    }, 2000);
  };

  const updateSettings = useCallback((patch: Partial<SiteSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(SITE_SETTINGS_STORAGE_KEY, JSON.stringify(next));
        } catch (err) {
          console.error('サイト設定の保存に失敗しました:', err);
        }
      }
      return next;
    });
    showSavedFeedback('設定を保存しました');
  }, []);

  const resetSettings = useCallback(() => {
    if (!window.confirm('サイト設定を初期値に戻しますか？')) return;
    setSettings(DEFAULT_SITE_SETTINGS);
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(SITE_SETTINGS_STORAGE_KEY);
      } catch (err) {
        console.error('サイト設定のリセットに失敗しました:', err);
      }
    }
    showSavedFeedback('初期値に戻しました');
  }, []);

  const handleTabSwitch = (tab: 'archive' | 'ichiniko') => {
    setActiveTab(tab);
    router.replace(`/settings?tab=${tab}`);
  };

  return (
    <main className="min-h-screen bg-gray-50 text-gray-900 font-sans pb-16">
      <header className="bg-white border-b sticky top-0 z-30 shadow-sm">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xl shrink-0">⚙️</span>
            <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-gray-900 truncate">
              ニコすこ！ サイト設定
            </h1>
          </div>

          <Link
            href="/"
            className="text-xs sm:text-sm font-bold bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-1.5 rounded-full transition-colors shrink-0"
          >
            ← トップへ戻る
          </Link>
        </div>
      </header>

      <div className="max-w-3xl mx-auto px-4 pt-5 sm:pt-6 space-y-5">
        {/* ページ内の分岐タブ */}
        <div className="grid grid-cols-2 gap-1.5 bg-slate-200/80 p-1.5 rounded-xl">
          <button
            type="button"
            onClick={() => handleTabSwitch('archive')}
            className={`py-2.5 px-3 rounded-lg text-xs sm:text-sm font-extrabold transition-all cursor-pointer ${
              activeTab === 'archive'
                ? 'bg-white text-blue-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            📊 アーカイブ集計所
          </button>
          <button
            type="button"
            onClick={() => handleTabSwitch('ichiniko')}
            className={`py-2.5 px-3 rounded-lg text-xs sm:text-sm font-extrabold transition-all cursor-pointer ${
              activeTab === 'ichiniko'
                ? 'bg-white text-amber-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            ✨ 今日のいちニコ
          </button>
        </div>

        {savedNotice && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs sm:text-sm font-bold px-4 py-2.5 rounded-xl">
            ✅ {savedNotice}
          </div>
        )}

        {activeTab === 'archive' ? (
          <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-sm space-y-5">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <span>📊</span>
                <span>アーカイブ集計所の設定</span>
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                アーカイブ一覧の並び順や、配信解析グラフの初期表示を設定します。
              </p>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="page-setting-sort"
                className="block text-sm font-bold text-slate-800"
              >
                アーカイブ一覧のデフォルト並び順
              </label>
              <select
                id="page-setting-sort"
                value={settings.defaultSortOrder}
                onChange={(e) =>
                  updateSettings({
                    defaultSortOrder: e.target.value as SiteSettings['defaultSortOrder'],
                  })
                }
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 bg-white text-sm font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="newest">新しい順（配信日が新しい順）</option>
                <option value="oldest">古い順（配信日が古い順）</option>
                <option value="timestamps">タイムスタンプが多い順</option>
              </select>
            </div>

            <div className="space-y-3 pt-2 border-t border-slate-100">
              <div className="text-sm font-bold text-slate-800">
                配信盛り上がりグラフの初期表示
              </div>

              <label className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer select-none">
                <div>
                  <div className="text-sm font-bold text-slate-800">
                    赤棒：全タイムスタンプ
                  </div>
                  <div className="text-xs text-slate-500">
                    視聴者が付けたタイムスタンプ位置を棒グラフで表示します
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.defaultShowTsLine}
                  onChange={(e) =>
                    updateSettings({ defaultShowTsLine: e.target.checked })
                  }
                  className="w-5 h-5 text-blue-600 rounded border-slate-300 cursor-pointer shrink-0"
                />
              </label>

              <label className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer select-none">
                <div>
                  <div className="text-sm font-bold text-slate-800">
                    青線：ライブチャット量（毎分）
                  </div>
                  <div className="text-xs text-slate-500">
                    配信中のコメント速度の盛り上がりを折れ線で表示します
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.defaultShowChatLine}
                  onChange={(e) =>
                    updateSettings({ defaultShowChatLine: e.target.checked })
                  }
                  className="w-5 h-5 text-blue-600 rounded border-slate-300 cursor-pointer shrink-0"
                />
              </label>
            </div>
          </section>
        ) : (
          <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-sm space-y-5">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <span>✨</span>
                <span>今日のいちニコの設定</span>
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                トップ画面上部に表示される日替わりピックアップの表示設定です。
              </p>
            </div>

            <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer select-none">
              <div>
                <div className="text-sm font-bold text-slate-800">
                  「今日のいちニコ」カードを表示する
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  オフにするとトップ画面のピックアップカードを非表示にします
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.showIchinikoCard}
                onChange={(e) =>
                  updateSettings({ showIchinikoCard: e.target.checked })
                }
                className="w-5 h-5 text-amber-500 rounded border-slate-300 cursor-pointer shrink-0"
              />
            </label>

            <div className="bg-amber-50/80 border border-amber-200 rounded-xl p-4 text-xs text-amber-950 space-y-1.5">
              <div className="font-extrabold">💡 「今日のいちニコ」の仕様</div>
              <ul className="list-disc pl-4 space-y-1 text-amber-900 leading-relaxed">
                <li>日本時間（JST）の毎日 0:00 に全ユーザー共通で1シーンが選ばれます。</li>
                <li>「配信開始」「おつニコ」などの始まり・終わりの挨拶は自動で除外されます。</li>
                <li>「▶ 再生する」を押すと解析グラフを開かず該当の秒数から直接再生します。</li>
              </ul>
            </div>
          </section>
        )}

        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            onClick={resetSettings}
            className="text-xs sm:text-sm font-bold text-slate-500 hover:text-red-600 px-3 py-2 rounded-lg hover:bg-red-50 transition-colors cursor-pointer"
          >
            初期値に戻す
          </button>

          <Link
            href="/"
            className="text-xs sm:text-sm font-bold bg-slate-800 hover:bg-slate-900 text-white px-5 py-2.5 rounded-xl transition-colors"
          >
            完了してトップへ戻る
          </Link>
        </div>
      </div>
    </main>
  );
}

export default function SettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-gray-50 flex items-center justify-center text-sm text-gray-500">
          設定を読み込み中...
        </div>
      }
    >
      <SettingsPageContent />
    </Suspense>
  );
}