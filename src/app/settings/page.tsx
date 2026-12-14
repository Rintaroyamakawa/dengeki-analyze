'use client';

import { useState, useEffect, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { registerServiceWorker, syncPushSubscription } from '@/lib/pushSubscription';

type SiteSettings = {
  defaultSortOrder: 'newest' | 'oldest' | 'timestamps';
  defaultShowTsLine: boolean;
  defaultShowChatLine: boolean;
  showIchinikoCard: boolean;
  ichinikoNotifyEnabled: boolean;
  ichinikoNotifyHours: number[];
};

const DEFAULT_SITE_SETTINGS: SiteSettings = {
  defaultSortOrder: 'newest',
  defaultShowTsLine: true,
  defaultShowChatLine: true,
  showIchinikoCard: true,
  ichinikoNotifyEnabled: false,
  ichinikoNotifyHours: [20],
};

const SITE_SETTINGS_STORAGE_KEY = 'nicosuko_site_settings_v1';

const TIME_SLOTS: Array<{ hour: number; label: string; sub: string }> = [
  { hour: 0, label: '0時台', sub: '0:00〜' },
  { hour: 7, label: '7時台', sub: '朝' },
  { hour: 8, label: '8時台', sub: '朝' },
  { hour: 9, label: '9時台', sub: '朝' },
  { hour: 12, label: '12時台', sub: '昼' },
  { hour: 15, label: '15時台', sub: '午後' },
  { hour: 18, label: '18時台', sub: '夕方' },
  { hour: 19, label: '19時台', sub: '夜' },
  { hour: 20, label: '20時台', sub: '夜' },
  { hour: 21, label: '21時台', sub: '夜' },
  { hour: 22, label: '22時台', sub: '夜' },
  { hour: 23, label: '23時台', sub: '深夜' },
];

const getCurrentJstHour = (): number => {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tokyo',
    hour: '2-digit',
    hour12: false,
  });
  const parsed = Number.parseInt(formatter.format(new Date()), 10);
  return Number.isFinite(parsed) ? parsed % 24 : 0;
};

function SettingsPageContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const initialTab = searchParams.get('tab') === 'ichiniko' ? 'ichiniko' : 'archive';

  const [activeTab, setActiveTab] = useState<'archive' | 'ichiniko'>(initialTab);
  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [savedNotice, setSavedNotice] = useState<string>('');
  const [permissionState, setPermissionState] = useState<
    NotificationPermission | 'unsupported'
  >('default');
  const [syncingPush, setSyncingPush] = useState(false);

  const [manualHour, setManualHour] = useState<number>(0);
  const [cronSecretInput, setCronSecretInput] = useState<string>('');
  const [triggeringCron, setTriggeringCron] = useState(false);
  const [cronResult, setCronResult] = useState<string>('');

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam === 'ichiniko' || tabParam === 'archive') {
      setActiveTab(tabParam);
    }
  }, [searchParams]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    registerServiceWorker().catch((err) =>
      console.error('Service Worker 登録に失敗しました:', err)
    );

    if ('Notification' in window) {
      setPermissionState(Notification.permission);
    } else {
      setPermissionState('unsupported');
    }

    const raw = localStorage.getItem(SITE_SETTINGS_STORAGE_KEY);
    if (!raw) {
      setManualHour(DEFAULT_SITE_SETTINGS.ichinikoNotifyHours[0] ?? getCurrentJstHour());
      return;
    }
    try {
      const parsed = JSON.parse(raw) as Partial<SiteSettings>;
      const hours = Array.isArray(parsed.ichinikoNotifyHours)
        ? parsed.ichinikoNotifyHours
        : DEFAULT_SITE_SETTINGS.ichinikoNotifyHours;
      setSettings({
        ...DEFAULT_SITE_SETTINGS,
        ...parsed,
        ichinikoNotifyHours: hours,
      });
      setManualHour(hours.length > 0 ? hours[0] : getCurrentJstHour());
    } catch (e) {
      console.error('サイト設定の読み込みに失敗しました:', e);
    }
  }, []);

  const showSavedFeedback = (text = '設定を保存しました') => {
    setSavedNotice(text);
    window.setTimeout(() => {
      setSavedNotice((prev) => (prev === text ? '' : prev));
    }, 2600);
  };

  const persistLocalSettings = useCallback((next: SiteSettings) => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(SITE_SETTINGS_STORAGE_KEY, JSON.stringify(next));
    } catch (err) {
      console.error('サイト設定の保存に失敗しました:', err);
    }
  }, []);

  const updateSettings = useCallback(
    (patch: Partial<SiteSettings>, noticeText = '設定を保存しました') => {
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        persistLocalSettings(next);
        return next;
      });
      showSavedFeedback(noticeText);
    },
    [persistLocalSettings]
  );

  const runSubscriptionSync = async (enabled: boolean, hours: number[]) => {
    setSyncingPush(true);
    try {
      const res = await syncPushSubscription({ enabled, notifyHours: hours });
      if (!res.ok && res.reason === 'missing_vapid_public_key') {
        showSavedFeedback(
          'ローカル設定は保存しました（VAPID公開鍵未設定のためサーバー登録はStep 3で有効化）'
        );
      } else if (!res.ok) {
        showSavedFeedback('ローカル設定は保存しました（端末のPush購読は未完了です）');
      } else {
        showSavedFeedback(
          enabled ? '通知設定と端末購読を保存しました' : '通知をオフにしました'
        );
      }
    } catch (err) {
      console.error('Push購読同期エラー:', err);
      showSavedFeedback('ローカル設定は保存しました（購読通信でエラー）');
    } finally {
      setSyncingPush(false);
    }
  };

  const toggleNotifyEnabled = async (nextEnabled: boolean) => {
    if (typeof window === 'undefined') return;

    if (nextEnabled) {
      if (!('Notification' in window)) {
        updateSettings(
          { ichinikoNotifyEnabled: true },
          'このブラウザは通知に非対応です（設定のみ保存しました）'
        );
        return;
      }

      if (Notification.permission === 'default') {
        try {
          const result = await Notification.requestPermission();
          setPermissionState(result);
          if (result !== 'granted') {
            showSavedFeedback('通知が許可されませんでした（ブラウザ設定を確認してください）');
            return;
          }
        } catch (err) {
          console.error('通知許可リクエストに失敗:', err);
        }
      } else {
        setPermissionState(Notification.permission);
      }
    }

    const nextSettings: SiteSettings = {
      ...settings,
      ichinikoNotifyEnabled: nextEnabled,
    };
    setSettings(nextSettings);
    persistLocalSettings(nextSettings);

    if (!nextEnabled || Notification.permission === 'granted') {
      await runSubscriptionSync(nextEnabled, nextSettings.ichinikoNotifyHours);
    } else {
      showSavedFeedback('設定を保存しました');
    }
  };

  const toggleNotifyHour = async (hour: number) => {
    const exists = settings.ichinikoNotifyHours.includes(hour);
    const nextHours = exists
      ? settings.ichinikoNotifyHours.filter((h) => h !== hour)
      : [...settings.ichinikoNotifyHours, hour].sort((a, b) => a - b);

    const nextSettings: SiteSettings = {
      ...settings,
      ichinikoNotifyHours: nextHours,
    };
    setSettings(nextSettings);
    persistLocalSettings(nextSettings);

    if (!exists) {
      setManualHour(hour);
    }

    if (settings.ichinikoNotifyEnabled) {
      await runSubscriptionSync(true, nextHours);
    } else {
      showSavedFeedback('通知時間帯を保存しました');
    }
  };

  const handleSendTestNotification = async () => {
    if (typeof window === 'undefined') return;
    if (!('Notification' in window)) {
      showSavedFeedback('このブラウザは通知に非対応です');
      return;
    }

    let perm = Notification.permission;
    if (perm === 'default') {
      perm = await Notification.requestPermission();
      setPermissionState(perm);
    }

    if (perm !== 'granted') {
      showSavedFeedback('通知がブロックまたは未許可になっています');
      return;
    }

    const reg = await registerServiceWorker();
    if (reg) {
      await reg.showNotification('✨ 今日のいちニコ（テスト通知）', {
        body: 'タップするとニコすこ！の「今日のいちニコ」を開きます',
        icon: '/icon.png',
        data: { url: '/?ichiniko=1' },
      });
    } else {
      new Notification('✨ 今日のいちニコ（テスト通知）', {
        body: 'タップするとニコすこ！の「今日のいちニコ」を開きます',
        icon: '/icon.png',
      });
    }
    showSavedFeedback('ローカルテスト通知を送信しました');
  };

  const handleManualCronPush = async (targetHour: number) => {
    setTriggeringCron(true);
    setCronResult('');
    try {
      const headers: Record<string, string> = {};
      if (cronSecretInput.trim()) {
        headers['Authorization'] = `Bearer ${cronSecretInput.trim()}`;
      }
      const res = await fetch(`/api/cron/ichiniko-push?hour=${targetHour}`, {
        method: 'GET',
        headers,
        cache: 'no-store',
      });
      const data = await res.json();
      setCronResult(JSON.stringify(data, null, 2));
      if (res.ok && data?.ok) {
        showSavedFeedback(`${targetHour}時台として本番Web Push送信を実行しました`);
      } else {
        showSavedFeedback(`送信APIがエラーを返しました (HTTP ${res.status})`);
      }
    } catch (err) {
      console.error('手動Cron実行エラー:', err);
      setCronResult(
        JSON.stringify(
          { error: err instanceof Error ? err.message : '通信エラー' },
          null,
          2
        )
      );
    } finally {
      setTriggeringCron(false);
    }
  };

  const resetSettings = useCallback(async () => {
    if (!window.confirm('サイト設定を初期値に戻しますか？')) return;
    setSettings(DEFAULT_SITE_SETTINGS);
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(SITE_SETTINGS_STORAGE_KEY);
      } catch (err) {
        console.error('サイト設定のリセットに失敗しました:', err);
      }
    }
    await runSubscriptionSync(false, DEFAULT_SITE_SETTINGS.ichinikoNotifyHours);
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

        {(savedNotice || syncingPush) && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs sm:text-sm font-bold px-4 py-2.5 rounded-xl">
            {syncingPush ? '🔄 端末の通知購読を同期中...' : `✅ ${savedNotice}`}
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
                トップ画面の表示設定と、スマホ等への通知スケジュールを設定します。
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

            <div className="space-y-4 pt-3 border-t border-slate-100">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                    <span>🔔</span>
                    <span>「今日のいちニコ」通知</span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    指定した時間帯にふいに通知が届くようにします
                  </div>
                </div>

                <input
                  type="checkbox"
                  checked={settings.ichinikoNotifyEnabled}
                  onChange={(e) => toggleNotifyEnabled(e.target.checked)}
                  aria-label="今日のいちニコ通知をオンにする"
                  className="w-5 h-5 text-amber-500 rounded border-slate-300 cursor-pointer shrink-0"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                <span className="text-slate-600 font-bold">
                  ブラウザ通知の許可状態:{' '}
                  <span
                    className={
                      permissionState === 'granted'
                        ? 'text-emerald-700'
                        : permissionState === 'denied'
                        ? 'text-red-600'
                        : 'text-amber-700'
                    }
                  >
                    {permissionState === 'granted'
                      ? '許可済み'
                      : permissionState === 'denied'
                      ? 'ブロック中'
                      : permissionState === 'unsupported'
                      ? '非対応'
                      : '未設定'}
                  </span>
                </span>

                <button
                  type="button"
                  onClick={handleSendTestNotification}
                  className="font-bold text-amber-800 bg-amber-100 hover:bg-amber-200 px-3 py-1 rounded-lg transition-colors cursor-pointer"
                >
                  📲 ローカルテスト通知
                </button>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-slate-800">
                    通知する時間帯（複数選択可・JST）
                  </span>
                  <span className="text-[11px] text-slate-500 font-mono">
                    {settings.ichinikoNotifyHours.length > 0
                      ? settings.ichinikoNotifyHours.map((h) => `${h}時台`).join(' / ')
                      : '未選択'}
                  </span>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {TIME_SLOTS.map((slot) => {
                    const selected = settings.ichinikoNotifyHours.includes(slot.hour);
                    return (
                      <button
                        key={slot.hour}
                        type="button"
                        disabled={!settings.ichinikoNotifyEnabled}
                        onClick={() => toggleNotifyHour(slot.hour)}
                        className={`py-2 px-2.5 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                          selected
                            ? 'bg-amber-500 text-white border-amber-500 shadow-sm'
                            : 'bg-white hover:bg-amber-50 text-slate-700 border-slate-200'
                        }`}
                      >
                        <div className="text-xs font-extrabold">{slot.label}</div>
                        <div
                          className={`text-[10px] ${
                            selected ? 'text-amber-100' : 'text-slate-400'
                          }`}
                        >
                          {slot.sub}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 手動で本番Web Push送信APIを今すぐ叩く動作確認欄 */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-extrabold text-slate-800">
                      🚀 本番Web Push 手動トリガー（即時テスト）
                    </div>
                    <div className="text-[11px] text-slate-500">
                      指定した時間帯（JST）としてサーバーから通知を今すぐ送信します
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="手動送信する時間帯"
                    value={manualHour}
                    onChange={(e) => setManualHour(Number(e.target.value))}
                    className="border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-xs font-bold text-slate-800"
                  >
                    {Array.from({ length: 24 }, (_, h) => (
                      <option key={h} value={h}>
                        {h}時台として送信
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    disabled={triggeringCron}
                    onClick={() => handleManualCronPush(manualHour)}
                    className="text-xs font-extrabold bg-slate-800 hover:bg-slate-900 disabled:opacity-50 text-white px-3.5 py-1.5 rounded-lg transition-colors cursor-pointer"
                  >
                    {triggeringCron ? '送信中...' : '▶ 今すぐ本番Pushを送信'}
                  </button>

                  <button
                    type="button"
                    disabled={triggeringCron}
                    onClick={() => {
                      const nowH = getCurrentJstHour();
                      setManualHour(nowH);
                      handleManualCronPush(nowH);
                    }}
                    className="text-xs font-bold bg-white hover:bg-slate-100 disabled:opacity-50 text-slate-700 border border-slate-300 px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                  >
                    現在時刻（{getCurrentJstHour()}時台）で送信
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="password"
                    value={cronSecretInput}
                    onChange={(e) => setCronSecretInput(e.target.value)}
                    placeholder="CRON_SECRET（Vercel側にも設定している場合のみ入力）"
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-xs text-slate-700 placeholder:text-slate-400"
                  />
                </div>

                {cronResult && (
                  <pre className="bg-slate-900 text-emerald-300 text-[11px] font-mono p-2.5 rounded-lg overflow-x-auto leading-relaxed">
                    {cronResult}
                  </pre>
                )}
              </div>
            </div>

            <div className="bg-amber-50/80 border border-amber-200 rounded-xl p-4 text-xs text-amber-950 space-y-1.5">
              <div className="font-extrabold">💡 「今日のいちニコ」の仕様</div>
              <ul className="list-disc pl-4 space-y-1 text-amber-900 leading-relaxed">
                <li>日本時間（JST）の毎日 0:00 に全ユーザー共通で1シーンが選ばれます。</li>
                <li>「配信開始」「おつニコ」などの始まり・終わりの挨拶は自動で除外されます。</li>
                <li>「▶ 再生する」を押すと解析グラフを開かず該当の秒数から直接再生します。</li>
                <li>iPhone（iOS）でプッシュ通知を受け取るには、ブラウザから「ホーム画面に追加」してから通知を許可するのが確実です。</li>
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