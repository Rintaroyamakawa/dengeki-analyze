'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';

type ArchiveItem = {
  videoId: string;
  title: string;
  publishedAt: string | null;
  updatedAt: string;
  timestampCount: number;
  category?: string;
};

type SyncedVideo = {
  videoId: string;
  title: string;
  publishedAt: string;
};

type FiveAmRunItem = {
  id: number;
  runNumber: number;
  title: string;
  event: string;
  startedAt: string;
  updatedAt: string;
  status: string;
  conclusion: string | null;
  completedNormally: boolean;
  hasMissingInfo: boolean;
  missingInfoNotes: string[];
  url: string;
};

const SERIES_OPTIONS = [
  'マリオシリーズ',
  'ゼルダの伝説シリーズ',
  'ポケモンシリーズ',
  'その他',
] as const;

type SeriesOption = (typeof SERIES_OPTIONS)[number];

const DEFAULT_CHANNEL_ID = '@DengekiNico';

const DEFAULT_CATEGORIES = [
  '🎤 歌枠',
  '⏳ 耐久配信',
  '🎉 記念配信',
  '🎧 ASMR',
  '🤝 コラボ',
  '☕ 雑談',
  '🎬 同時視聴',
  '🍄 スーパーマリオ64',
  '☀️ スーパーマリオサンシャイン',
  '✨ スーパーマリオギャラクシー２',
  '🌟 マリオギャラクシー',
  '⭐ スーパーマリオRPG',
  '📜 ペーパーマリオRPG',
  '💫 スーパーマリオ 3Dワールド',
  '🐈 スーパーマリオ フューリーワールド',
  '🗡️ ブレスオブザワイルド',
  '🏹 ティアーズ オブ ザ キングダム',
  '🛡️ 時のオカリナ',
  '⚡ ポケモンBW',
  '🔴 ポケモン赤緑',
  '🥁 リズム天国 ミラクルスターズ',
  '✏️ 漢字でGO！',
];

const DEFAULT_SERIES_MAP: Record<string, SeriesOption> = {
  '🍄 スーパーマリオ64': 'マリオシリーズ',
  '☀️ スーパーマリオサンシャイン': 'マリオシリーズ',
  '✨ スーパーマリオギャラクシー２': 'マリオシリーズ',
  '🌟 マリオギャラクシー': 'マリオシリーズ',
  '⭐ スーパーマリオRPG': 'マリオシリーズ',
  '📜 ペーパーマリオRPG': 'マリオシリーズ',
  '💫 スーパーマリオ 3Dワールド': 'マリオシリーズ',
  '🐈 スーパーマリオ フューリーワールド': 'マリオシリーズ',
  '🗡️ ブレスオブザワイルド': 'ゼルダの伝説シリーズ',
  '🏹 ティアーズ オブ ザ キングダム': 'ゼルダの伝説シリーズ',
  '🛡️ 時のオカリナ': 'ゼルダの伝説シリーズ',
  '⚡ ポケモンBW': 'ポケモンシリーズ',
  '🔴 ポケモン赤緑': 'ポケモンシリーズ',
  '🎤 歌枠': 'その他',
  '⏳ 耐久配信': 'その他',
  '🎉 記念配信': 'その他',
  '🎧 ASMR': 'その他',
  '🤝 コラボ': 'その他',
  '☕ 雑談': 'その他',
  '🎬 同時視聴': 'その他',
  '🥁 リズム天国 ミラクルスターズ': 'その他',
  '✏️ 漢字でGO！': 'その他',
};

const DEFAULT_CATEGORY_KEYWORDS: Record<string, string[]> = {
  '🔴 ポケモン赤緑': [
    'ポケモン赤緑',
    '赤緑',
    'ポケットモンスター 赤',
    'ポケットモンスター 緑',
    'ポケモン赤',
    'ポケモン緑',
  ],
  '⚡ ポケモンBW': [
    'ポケモンBW',
    'BW',
    'ホワイト',
    'ブラック',
    'ポケモン',
    'ポケットモンスター',
  ],
  '🐈 スーパーマリオ フューリーワールド': ['フューリーワールド'],
  '💫 スーパーマリオ 3Dワールド': ['3Dワールド', '３Ｄワールド'],
  '🍄 スーパーマリオ64': ['マリオ64', 'スーパーマリオ64'],
  '☀️ スーパーマリオサンシャイン': ['サンシャイン'],
  '✨ スーパーマリオギャラクシー２': ['ギャラクシー２', 'ギャラクシー2'],
  '🌟 マリオギャラクシー': ['ギャラクシー'],
  '📜 ペーパーマリオRPG': ['ペーパーマリオ'],
  '⭐ スーパーマリオRPG': ['マリオRPG'],
  '🥁 リズム天国 ミラクルスターズ': ['リズム天国', 'ミラクルスターズ'],
  '🏹 ティアーズ オブ ザ キングダム': [
    'ティアキン',
    'TotK',
    'ティアーズ オブ ザ キングダム',
    'ティアーズオブザキングダム',
  ],
  '🗡️ ブレスオブザワイルド': [
    'ブレワイ',
    'BotW',
    'ブレス オブ ザ ワイルド',
    'ブレスオブザワイルド',
  ],
  '🛡️ 時のオカリナ': ['時のオカリナ', '時オカ'],
  '✏️ 漢字でGO！': ['漢字でGO'],
  '🎬 同時視聴': ['同時視聴', 'ウォッチパーティ'],
  '🎤 歌枠': ['歌枠', '歌ってみた', 'カラオケ'],
  '⏳ 耐久配信': ['耐久'],
  '🎉 記念配信': ['記念', '万人', '周年', '初配信'],
  '🎧 ASMR': ['ASMR'],
  '🤝 コラボ': ['コラボ', 'ゲスト', '対談', 'Phasmophobia'],
  '☕ 雑談': ['雑談', '振り返り'],
};

function normalizeCategoryName(name: string): string {
  if (name === '🐈 スーパーマリオ 3Dワールド') {
    return '💫 スーパーマリオ 3Dワールド';
  }
  return name;
}

function parseKeywordsInput(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[、,，]/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0)
    )
  );
}

function normalizeYoutubeUrl(input: string): string {
  const trimmed = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return `https://www.youtube.com/watch?v=${trimmed}`;
  }
  return trimmed;
}

function formatDateTimeJp(iso?: string | null): string {
  if (!iso) return '不明';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '不明';
  return d.toLocaleString('ja-JP', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export default function AdminPage() {
  const [archives, setArchives] = useState<ArchiveItem[]>([]);
  const [categories, setCategories] = useState<string[]>(DEFAULT_CATEGORIES);
  const [seriesMap, setSeriesMap] = useState<Record<string, string>>(DEFAULT_SERIES_MAP);
  const [categoryKeywords, setCategoryKeywords] =
    useState<Record<string, string[]>>(DEFAULT_CATEGORY_KEYWORDS);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategorySeries, setNewCategorySeries] = useState<SeriesOption>('その他');
  const [newCategoryKeywords, setNewCategoryKeywords] = useState('');

  // ✏️ 項目名変更用のステート
  const [editingCategory, setEditingCategory] = useState<string | null>(null);
  const [editingCategoryName, setEditingCategoryName] = useState('');

  // 🔑 キーワード編集パネル＆個別キーワード名称変更ステート
  const [openKeywordsCategory, setOpenKeywordsCategory] = useState<string | null>(null);
  const [addKeywordText, setAddKeywordText] = useState('');
  const [renamingKeyword, setRenamingKeyword] = useState<{
    category: string;
    index: number;
    value: string;
  } | null>(null);

  const [loading, setLoading] = useState(true);

  // 📂 開閉ステート
  const [isCategoryListOpen, setIsCategoryListOpen] = useState(true);
  const [isSavedListOpen, setIsSavedListOpen] = useState(true);

  // ⏰ 5時巡回履歴ステート
  const [fiveAmRuns, setFiveAmRuns] = useState<FiveAmRunItem[]>([]);
  const [isFiveAmFiltered, setIsFiveAmFiltered] = useState(true);
  const [fiveAmActionsUrl, setFiveAmActionsUrl] = useState(
    'https://github.com/Rintaroyamakawa/dengeki-analyze/actions/workflows/auto-sync-dengekiniko.yml'
  );
  const [fiveAmError, setFiveAmError] = useState('');
  const [loadingFiveAm, setLoadingFiveAm] = useState(false);

  // 同期・収集用ステート
  const [channelInput, setChannelInput] = useState(DEFAULT_CHANNEL_ID);
  const [uncollectedVideos, setUncollectedVideos] = useState<SyncedVideo[]>([]);
  const [showUncollectedList, setShowUncollectedList] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isCollecting, setIsCollecting] = useState(false);
  // 🔀 GitHub手動更新用ステート
  const [isPushing, setIsPushing] = useState(false);
  const [bulkUrls, setBulkUrls] = useState('');
  const [statusText, setStatusText] = useState('準備完了');
  const [noticeMessage, setNoticeMessage] = useState('');

  const fetchFiveAmRuns = useCallback(async () => {
    setLoadingFiveAm(true);
    setFiveAmError('');
    try {
      const res = await fetch('/api/five-am-runs', { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (json.actionsUrl) {
        setFiveAmActionsUrl(json.actionsUrl);
      }
      if (!res.ok) {
        throw new Error(json.error || '5時巡回履歴の取得に失敗しました');
      }
      setFiveAmRuns(Array.isArray(json.runs) ? json.runs : []);
      setIsFiveAmFiltered(Boolean(json.isFiveAmFiltered));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '5時巡回履歴の取得に失敗しました';
      setFiveAmError(msg);
    } finally {
      setLoadingFiveAm(false);
    }
  }, []);

  const persistConfig = useCallback(
    async (
      nextCategories: string[],
      nextSeriesMap: Record<string, string>,
      nextManualAssignments: Record<string, string>,
      nextKeywords: Record<string, string[]>
    ) => {
      localStorage.setItem('custom_categories', JSON.stringify(nextCategories));
      localStorage.setItem('category_series_map', JSON.stringify(nextSeriesMap));
      localStorage.setItem('manual_assignments', JSON.stringify(nextManualAssignments));
      localStorage.setItem('category_keywords', JSON.stringify(nextKeywords));

      try {
        await fetch('/api/category-config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            categories: nextCategories,
            seriesMap: nextSeriesMap,
            manualAssignments: nextManualAssignments,
            categoryKeywords: nextKeywords,
          }),
        });
      } catch (e) {
        console.error('設定ファイル保存エラー:', e);
      }
    },
    []
  );

  const buildManualAssignments = useCallback((list: ArchiveItem[]) => {
    const manualMap: Record<string, string> = {};
    list.forEach((item) => {
      if (item.category) {
        manualMap[item.videoId] = normalizeCategoryName(item.category);
      }
    });
    return manualMap;
  }, []);

  // ローカル保存済みデータの取得
  const fetchArchives = useCallback(async (overrideManualMap?: Record<string, string>) => {
    try {
      const res = await fetch('/api/data');
      if (res.ok) {
        const list = await res.json();
        const manualMap: Record<string, string> =
          overrideManualMap ?? JSON.parse(localStorage.getItem('manual_assignments') || '{}');
        const initialized = list.map((item: ArchiveItem) => ({
          ...item,
          category: normalizeCategoryName(manualMap[item.videoId] || ''),
        }));
        setArchives(initialized);
        return initialized as ArchiveItem[];
      }
    } catch (e) {
      console.error('データ取得エラー:', e);
    } finally {
      setLoading(false);
    }
    return [];
  }, []);

  useEffect(() => {
    const init = async () => {
      let baseCategories = [...DEFAULT_CATEGORIES];
      let baseSeriesMap: Record<string, string> = { ...DEFAULT_SERIES_MAP };
      let baseAssignments: Record<string, string> = {};
      let baseKeywords: Record<string, string[]> = { ...DEFAULT_CATEGORY_KEYWORDS };

      const savedCategories = localStorage.getItem('custom_categories');
      if (savedCategories) {
        try {
          const parsed = JSON.parse(savedCategories);
          if (Array.isArray(parsed)) {
            baseCategories = parsed.map((c: string) => normalizeCategoryName(c));
          }
        } catch (e) {
          console.error(e);
        }
      }

      const savedSeriesMap = localStorage.getItem('category_series_map');
      if (savedSeriesMap) {
        try {
          baseSeriesMap = { ...baseSeriesMap, ...JSON.parse(savedSeriesMap) };
        } catch (e) {
          console.error(e);
        }
      }

      const savedAssignments = localStorage.getItem('manual_assignments');
      if (savedAssignments) {
        try {
          baseAssignments = JSON.parse(savedAssignments);
        } catch (e) {
          console.error(e);
        }
      }

      const savedKeywords = localStorage.getItem('category_keywords');
      if (savedKeywords) {
        try {
          const parsedKw = JSON.parse(savedKeywords);
          if (parsedKw && typeof parsedKw === 'object') {
            baseKeywords = { ...baseKeywords, ...parsedKw };
          }
        } catch (e) {
          console.error(e);
        }
      }

      try {
        const cfgRes = await fetch('/api/category-config');
        if (cfgRes.ok) {
          const serverCfg = await cfgRes.json();
          if (Array.isArray(serverCfg.categories) && serverCfg.categories.length > 0) {
            baseCategories = serverCfg.categories.map((c: string) => normalizeCategoryName(c));
          }
          if (serverCfg.seriesMap && typeof serverCfg.seriesMap === 'object') {
            baseSeriesMap = { ...baseSeriesMap, ...serverCfg.seriesMap };
          }
          if (serverCfg.manualAssignments && typeof serverCfg.manualAssignments === 'object') {
            baseAssignments = { ...baseAssignments, ...serverCfg.manualAssignments };
            localStorage.setItem('manual_assignments', JSON.stringify(baseAssignments));
          }
          if (serverCfg.categoryKeywords && typeof serverCfg.categoryKeywords === 'object') {
            baseKeywords = { ...baseKeywords, ...serverCfg.categoryKeywords };
          }
        }
      } catch (e) {
        console.error(e);
      }

      baseCategories.forEach((cat) => {
        if (!baseSeriesMap[cat]) {
          baseSeriesMap[cat] = 'その他';
        }
      });

      setCategories(baseCategories);
      setSeriesMap(baseSeriesMap);
      setCategoryKeywords(baseKeywords);

      const savedChannel = localStorage.getItem('sync_channel_input');
      if (savedChannel && (savedChannel.startsWith('UC') || savedChannel.startsWith('@'))) {
        setChannelInput(savedChannel);
      }
      await fetchArchives(baseAssignments);
      await fetchFiveAmRuns();
    };
    init();
  }, [fetchArchives, fetchFiveAmRuns]);

  const showNotice = (msg: string) => {
    setNoticeMessage(msg);
    setTimeout(() => setNoticeMessage(''), 3000);
  };

  // 🔀 最新のキーワード・項目設定を保存してからGitHubへプッシュ
  const handleGitPush = async () => {
    setIsPushing(true);
    setStatusText('キーワード設定を保存中...');
    try {
      const currentManualAssignments = buildManualAssignments(archives);

      localStorage.setItem('custom_categories', JSON.stringify(categories));
      localStorage.setItem('category_series_map', JSON.stringify(seriesMap));
      localStorage.setItem('manual_assignments', JSON.stringify(currentManualAssignments));
      localStorage.setItem('category_keywords', JSON.stringify(categoryKeywords));

      const saveCfgRes = await fetch('/api/category-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          categories,
          seriesMap,
          manualAssignments: currentManualAssignments,
          categoryKeywords,
        }),
      });
      if (!saveCfgRes.ok) {
        const cfgErr = await saveCfgRes.json().catch(() => ({}));
        throw new Error(cfgErr.error || 'キーワード設定の保存に失敗しました');
      }

      setStatusText('GitHubへ変更をプッシュ中...');
      const res = await fetch('/api/git-push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          categories,
          seriesMap,
          manualAssignments: currentManualAssignments,
          categoryKeywords,
        }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(result.error || 'GitHubへのプッシュに失敗しました');
      }
      setStatusText('GitHubへの更新が完了しました（Vercelの反映をお待ちください）');
      showNotice('キーワード設定を保存してGitHubへ更新しました！');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'GitHub更新エラーが発生しました';
      setStatusText(`エラー: ${msg}`);
      showNotice(`GitHub更新に失敗しました: ${msg}`);
    } finally {
      setIsPushing(false);
    }
  };

  // チャンネル同期
  const handleSyncChannel = async () => {
    if (!channelInput.trim()) return;
    setIsSyncing(true);
    setStatusText('チャンネルの配信リストを同期中...');
    localStorage.setItem('sync_channel_input', channelInput.trim());

    try {
      const res = await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channelInput: channelInput.trim() }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || '同期に失敗しました');
      }

      const collectedIds = new Set(archives.map((a) => a.videoId));
      const allVideos: SyncedVideo[] = data.videos || [];
      const uncollected = allVideos.filter((v) => !collectedIds.has(v.videoId));

      setUncollectedVideos(uncollected);
      if (uncollected.length > 0) {
        setShowUncollectedList(true);
      }
      setStatusText(`同期完了（全${allVideos.length}件中、未収集 ${uncollected.length}件）`);
      showNotice(`チャンネル同期成功：未収集 ${uncollected.length}件`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '同期エラーが発生しました';
      setStatusText(`エラー: ${msg}`);
    } finally {
      setIsSyncing(false);
    }
  };

  // 単一動画の解析 ＆ 保存
  const analyzeAndSaveVideo = async (videoInput: string, fallbackPublishedAt?: string) => {
    const fullUrl = normalizeYoutubeUrl(videoInput);

    const analyzeRes = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: fullUrl }),
    });
    const analyzedData = await analyzeRes.json();
    if (!analyzeRes.ok) {
      throw new Error(analyzedData.error || '動画の解析に失敗しました');
    }

    const payloadToSave = {
      ...analyzedData,
      publishedAt: analyzedData.publishedAt || fallbackPublishedAt || null,
    };

    const saveRes = await fetch('/api/data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payloadToSave),
    });
    if (!saveRes.ok) {
      throw new Error('JSONファイルの保存に失敗しました');
    }

    return payloadToSave;
  };

  // 🚀 未収集の配信をすべて一括で自動収集する ＋ 完了後に自動Gitプッシュ
  const handleAutoCollectAll = async () => {
    let targetUncollected = uncollectedVideos;
    if (targetUncollected.length === 0) {
      setStatusText('未収集リストを取得中...');
      setIsCollecting(true);
      try {
        const res = await fetch('/api/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ channelInput: channelInput.trim() }),
        });
        const data = await res.json();
        if (res.ok) {
          const collectedIds = new Set(archives.map((a) => a.videoId));
          const allVideos: SyncedVideo[] = data.videos || [];
          targetUncollected = allVideos.filter((v) => !collectedIds.has(v.videoId));
          setUncollectedVideos(targetUncollected);
        }
      } catch (e) {
        console.error(e);
      }
      setIsCollecting(false);
    }

    if (targetUncollected.length === 0) {
      showNotice('新着の未収集配信はありませんでした！（先に「チャンネルを同期する」を押してみてください）');
      return;
    }

    setIsCollecting(true);
    let successCount = 0;
    const total = targetUncollected.length;

    for (let i = 0; i < total; i++) {
      const video = targetUncollected[i];
      setStatusText(`自動収集中 (${i + 1}/${total}): ${video.title}`);
      try {
        await analyzeAndSaveVideo(video.videoId, video.publishedAt);
        successCount++;
      } catch (e) {
        console.error(`${video.videoId} 収集失敗:`, e);
      }
    }

    const updatedList = await fetchArchives();
    try {
      const res = await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channelInput: channelInput.trim() }),
      });
      const data = await res.json();
      if (res.ok) {
        const collectedIds = new Set(updatedList.map((a) => a.videoId));
        setUncollectedVideos((data.videos || []).filter((v: SyncedVideo) => !collectedIds.has(v.videoId)));
      }
    } catch (e) {
      console.error(e);
    }

    setStatusText(`完了！（${successCount}/${total}件保存完了。GitHubへ自動反映中...）`);
    try {
      const pushRes = await fetch('/api/git-push', { method: 'POST' });
      if (pushRes.ok) {
        showNotice(`${successCount}件の収集 ＆ GitHubへの自動反映が完了しました！`);
      } else {
        console.warn('Git自動プッシュに失敗しました');
        showNotice(`${successCount}件保存しましたが、GitHubへの反映は手動で行ってください。`);
      }
    } catch (pushErr) {
      console.error('Git自動プッシュエラー:', pushErr);
    }

    setIsCollecting(false);
    setStatusText(`完了！（${successCount}/${total}件の保存とGitHub同期が完了）`);
  };

  // 個別URL収集
  const handleCollectBulkUrls = async () => {
    const lines = bulkUrls
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    if (lines.length === 0) return;

    setIsCollecting(true);
    let successCount = 0;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      setStatusText(`個別URLを収集中 (${i + 1}/${lines.length}): ${line}`);
      try {
        await analyzeAndSaveVideo(line);
        successCount++;
      } catch (e) {
        console.error(`${line} 収集失敗:`, e);
      }
    }

    setBulkUrls('');
    await fetchArchives();

    setStatusText(`完了！（個別保存完了。GitHubへ自動反映中...）`);
    try {
      await fetch('/api/git-push', { method: 'POST' });
    } catch (e) {
      console.error('Git自動プッシュエラー:', e);
    }

    setIsCollecting(false);
    setStatusText(`完了！（${successCount}/${lines.length}件をJSON保存＆GitHub同期しました）`);
    showNotice(`${successCount}件の個別データを収集・保存しました！`);
  };

  // 新しいカテゴリの追加
  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = normalizeCategoryName(newCategoryName.trim());
    if (!trimmed) return;
    if (categories.includes(trimmed)) {
      alert('すでに存在する項目です');
      return;
    }

    const parsedKw = parseKeywordsInput(newCategoryKeywords);
    const fallbackKw =
      parsedKw.length > 0
        ? parsedKw
        : [trimmed.replace(/^[^\p{L}\p{N}]+/u, '').trim()].filter(Boolean);

    const updatedCategories = [...categories, trimmed];
    const updatedSeriesMap = {
      ...seriesMap,
      [trimmed]: newCategorySeries,
    };
    const updatedKeywords = {
      ...categoryKeywords,
      [trimmed]: fallbackKw,
    };

    setCategories(updatedCategories);
    setSeriesMap(updatedSeriesMap);
    setCategoryKeywords(updatedKeywords);
    await persistConfig(
      updatedCategories,
      updatedSeriesMap,
      buildManualAssignments(archives),
      updatedKeywords
    );

    setNewCategoryName('');
    setNewCategoryKeywords('');
    showNotice(`「${trimmed}」を追加しました！`);
  };

  // シリーズ別分類の変更
  const handleSeriesChange = async (cat: string, nextSeries: string) => {
    const updatedSeriesMap = {
      ...seriesMap,
      [cat]: nextSeries,
    };
    setSeriesMap(updatedSeriesMap);
    await persistConfig(
      categories,
      updatedSeriesMap,
      buildManualAssignments(archives),
      categoryKeywords
    );
    showNotice(`「${cat}」の分類を「${nextSeries}」に変更しました！`);
  };

  // 🔑 キーワード管理パネルの開閉
  const toggleKeywordsPanel = (cat: string) => {
    setEditingCategory(null);
    setRenamingKeyword(null);
    setAddKeywordText('');
    setOpenKeywordsCategory((prev) => (prev === cat ? null : cat));
  };

  // 🔑 キーワード追加
  const handleAddKeywordToCategory = async (cat: string) => {
    const additions = parseKeywordsInput(addKeywordText);
    if (additions.length === 0) return;

    const current = categoryKeywords[cat] || [];
    const nextList = Array.from(new Set([...current, ...additions]));
    const updatedKeywords = {
      ...categoryKeywords,
      [cat]: nextList,
    };

    setCategoryKeywords(updatedKeywords);
    setAddKeywordText('');
    await persistConfig(
      categories,
      seriesMap,
      buildManualAssignments(archives),
      updatedKeywords
    );
    showNotice(`「${cat}」にキーワードを追加しました！（GitHub更新で反映）`);
  };

  // 🔑 キーワードの名称変更を確定
  const handleConfirmRenameKeyword = async () => {
    if (!renamingKeyword) return;
    const { category, index, value } = renamingKeyword;
    const trimmed = value.trim();
    const current = [...(categoryKeywords[category] || [])];

    if (!trimmed) {
      current.splice(index, 1);
    } else {
      current[index] = trimmed;
    }

    const nextList = Array.from(new Set(current));
    const updatedKeywords = {
      ...categoryKeywords,
      [category]: nextList,
    };

    setCategoryKeywords(updatedKeywords);
    setRenamingKeyword(null);
    await persistConfig(
      categories,
      seriesMap,
      buildManualAssignments(archives),
      updatedKeywords
    );
    showNotice(`「${category}」のキーワードを更新しました！（GitHub更新で反映）`);
  };

  // 🔑 キーワードの削除
  const handleDeleteKeywordFromCategory = async (cat: string, targetIndex: number) => {
    const current = categoryKeywords[cat] || [];
    const nextList = current.filter((_, idx) => idx !== targetIndex);
    const updatedKeywords = {
      ...categoryKeywords,
      [cat]: nextList,
    };

    if (renamingKeyword?.category === cat && renamingKeyword.index === targetIndex) {
      setRenamingKeyword(null);
    }

    setCategoryKeywords(updatedKeywords);
    await persistConfig(
      categories,
      seriesMap,
      buildManualAssignments(archives),
      updatedKeywords
    );
    showNotice(`「${cat}」からキーワードを削除しました！（GitHub更新で反映）`);
  };

  // ✏️ 項目名変更の開始
  const startRenameCategory = (cat: string) => {
    setOpenKeywordsCategory(null);
    setRenamingKeyword(null);
    setEditingCategory(cat);
    setEditingCategoryName(cat);
  };

  // ✏️ 項目名の確定
  const handleConfirmRenameCategory = async (oldName: string) => {
    const trimmed = normalizeCategoryName(editingCategoryName.trim());
    if (!trimmed) {
      alert('項目名を入力してください');
      return;
    }
    if (trimmed === oldName) {
      setEditingCategory(null);
      return;
    }
    if (categories.includes(trimmed)) {
      alert('すでに存在する項目名です');
      return;
    }

    const updatedCategories = categories.map((c) => (c === oldName ? trimmed : c));
    const currentSeries = seriesMap[oldName] || 'その他';
    const updatedSeriesMap: Record<string, string> = { ...seriesMap, [trimmed]: currentSeries };
    delete updatedSeriesMap[oldName];

    const updatedKeywords: Record<string, string[]> = { ...categoryKeywords };
    if (updatedKeywords[oldName]) {
      updatedKeywords[trimmed] = updatedKeywords[oldName];
      delete updatedKeywords[oldName];
    }

    const updatedArchives = archives.map((item) =>
      item.category === oldName ? { ...item, category: trimmed } : item
    );

    setCategories(updatedCategories);
    setSeriesMap(updatedSeriesMap);
    setCategoryKeywords(updatedKeywords);
    setArchives(updatedArchives);
    await persistConfig(
      updatedCategories,
      updatedSeriesMap,
      buildManualAssignments(updatedArchives),
      updatedKeywords
    );

    setEditingCategory(null);
    setEditingCategoryName('');
    showNotice(`「${oldName}」を「${trimmed}」に変更しました！`);
  };

  // 🗑️ 項目の削除
  const handleDeleteCategory = async (targetCat: string) => {
    if (!confirm(`項目「${targetCat}」を削除しますか？（この項目が手動設定されていた配信は未設定に戻ります）`)) {
      return;
    }

    const updatedCategories = categories.filter((c) => c !== targetCat);
    const updatedSeriesMap: Record<string, string> = { ...seriesMap };
    delete updatedSeriesMap[targetCat];

    const updatedKeywords: Record<string, string[]> = { ...categoryKeywords };
    delete updatedKeywords[targetCat];

    if (editingCategory === targetCat) {
      setEditingCategory(null);
      setEditingCategoryName('');
    }
    if (openKeywordsCategory === targetCat) {
      setOpenKeywordsCategory(null);
    }

    const updatedArchives = archives.map((item) =>
      item.category === targetCat ? { ...item, category: '' } : item
    );

    setCategories(updatedCategories);
    setSeriesMap(updatedSeriesMap);
    setCategoryKeywords(updatedKeywords);
    setArchives(updatedArchives);
    await persistConfig(
      updatedCategories,
      updatedSeriesMap,
      buildManualAssignments(updatedArchives),
      updatedKeywords
    );

    showNotice(`項目「${targetCat}」を削除しました！`);
  };

  // カテゴリ変更
  const handleCategoryChange = async (videoId: string, newCat: string) => {
    const updated = archives.map((item) =>
      item.videoId === videoId ? { ...item, category: newCat } : item
    );
    setArchives(updated);
    await persistConfig(
      categories,
      seriesMap,
      buildManualAssignments(updated),
      categoryKeywords
    );
    showNotice('項目設定を保存しました！');
  };

  return (
    <main className="min-h-screen bg-white text-gray-900 font-sans pb-20">
      <header className="bg-white border-b sticky top-0 z-30">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between">
          <h1 className="text-xl font-extrabold tracking-tight text-gray-900">
            ローカルデータ収集ダッシュボード
          </h1>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleGitPush}
              disabled={isPushing || isSyncing || isCollecting}
              className="text-xs font-bold bg-gray-900 hover:bg-gray-800 disabled:bg-gray-400 text-white px-3 py-1.5 rounded transition-colors cursor-pointer"
            >
              {isPushing ? 'GitHub更新中...' : '🐙 GitHub更新'}
            </button>
            <Link
              href="/"
              className="text-xs font-bold bg-gray-100 hover:bg-gray-200 text-gray-700 px-3 py-1.5 rounded transition-colors"
            >
              🏠 サイトに戻る
            </Link>
          </div>
        </div>
      </header>

      <div className="max-w-4xl mx-auto px-4 pt-6 space-y-8">
        {noticeMessage && (
          <div className="bg-green-50 border border-green-200 text-green-700 p-3 rounded-lg text-sm font-bold">
            ✨ {noticeMessage}
          </div>
        )}

        {/* 1. YouTubeチャンネル自動同期センター */}
        <section className="bg-blue-50/70 border border-blue-200 rounded-xl p-5 space-y-3">
          <div className="space-y-1">
            <h2 className="text-sm font-extrabold text-blue-950">
              YouTubeチャンネル自動同期センター
            </h2>
            <p className="text-xs text-blue-800">
              1. チャンネルIDで同期して全配信をリストに登録し、2. 未収集の配信を一括で自動取得できます。
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={channelInput}
              onChange={(e) => setChannelInput(e.target.value)}
              disabled={isSyncing || isCollecting}
              placeholder="チャンネルID (UC...) または @ハンドル"
              className="border border-blue-300 bg-white px-3 py-2 flex-1 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="button"
              onClick={handleSyncChannel}
              disabled={isSyncing || isCollecting || !channelInput.trim()}
              className="bg-blue-600 hover:bg-blue-700 disabled:bg-gray-400 text-white font-bold text-xs px-5 py-2.5 rounded-lg transition-colors shrink-0"
            >
              {isSyncing ? '同期中...' : 'チャンネルを同期する'}
            </button>
          </div>

          <button
            type="button"
            onClick={handleAutoCollectAll}
            disabled={isCollecting || isSyncing || !channelInput.trim()}
            className="w-full py-2.5 rounded-lg font-bold text-xs text-white transition-colors bg-purple-600 hover:bg-purple-700 shadow-sm disabled:bg-gray-400"
          >
            🚀 未収集の配信 ({uncollectedVideos.length}件) をすべて一括で自動収集する
          </button>

          {/* 未収集リストのアコーディオン */}
          {uncollectedVideos.length > 0 && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowUncollectedList((prev) => !prev)}
                className="w-full flex items-center justify-between bg-white hover:bg-blue-50 border border-blue-200 text-blue-900 font-bold text-xs px-3.5 py-2 rounded-lg transition-colors"
              >
                <span>📋 未収集の配信一覧を確認する（{uncollectedVideos.length}件）</span>
                <span>{showUncollectedList ? '▲ 閉じる' : '▼ 開く'}</span>
              </button>

              {showUncollectedList && (
                <div className="mt-2 bg-white border border-blue-200 rounded-lg max-h-80 overflow-y-auto divide-y divide-gray-100">
                  {uncollectedVideos.map((video, index) => (
                    <div
                      key={video.videoId}
                      className="p-2.5 flex items-center justify-between gap-3 hover:bg-gray-50"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <span className="text-[11px] font-mono text-gray-400 w-6 text-right shrink-0">
                          {index + 1}.
                        </span>
                        <img
                          src={`https://i.ytimg.com/vi/${video.videoId}/mqdefault.jpg`}
                          alt={video.title}
                          className="w-20 aspect-video object-cover rounded shrink-0 bg-gray-900"
                        />
                        <div className="min-w-0 flex-1">
                          <a
                            href={`https://www.youtube.com/watch?v=${video.videoId}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs font-bold text-gray-800 hover:text-blue-600 line-clamp-1 block"
                          >
                            {video.title}
                          </a>
                          <div className="flex items-center gap-3 text-[11px] text-gray-500 mt-0.5 font-mono">
                            <span>
                              投稿・配信日時:{' '}
                              {video.publishedAt
                                ? new Date(video.publishedAt).toLocaleString('ja-JP', {
                                    year: 'numeric',
                                    month: '2-digit',
                                    day: '2-digit',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })
                                : '不明'}
                            </span>
                            <span className="text-gray-400">ID: {video.videoId}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        {/* 2. 個別URL収集 */}
        <section className="space-y-2.5">
          <label className="block text-xs font-extrabold text-gray-800">
            個別収集したい配信のURL（1行に1つ）
          </label>
          <textarea
            rows={4}
            value={bulkUrls}
            onChange={(e) => setBulkUrls(e.target.value)}
            disabled={isCollecting}
            placeholder="https://www.youtube.com/watch?v=xxxxx"
            className="w-full border border-gray-300 rounded-lg p-3 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={handleCollectBulkUrls}
              disabled={isCollecting || !bulkUrls.trim()}
              className="bg-emerald-600 hover:bg-emerald-700 disabled:bg-gray-400 text-white font-bold text-xs px-5 py-2.5 rounded-lg transition-colors"
            >
              選択したURLのデータを収集する
            </button>
            <span className="text-xs font-bold text-gray-600">
              ステータス: {statusText}
            </span>
          </div>
        </section>

        {/* 3. 項目の追加・シリーズ別分類・自動判定キーワード管理（コンパクト＆スクロール可） */}
        <section className="bg-gray-50 border border-gray-200 rounded-xl p-4 space-y-3">
          <div className="space-y-0.5">
            <h2 className="text-sm font-extrabold text-gray-800 flex items-center gap-1.5">
              <span>➕</span>
              <span>項目・自動判定キーワードの管理</span>
            </h2>
            <p className="text-[11px] text-gray-500">
              0件でも公開版に表示されます。各キーワードの名称変更・削除・追加が可能です（変更後は右上の「GitHub更新」で反映）。
            </p>
          </div>

          <form onSubmit={handleAddCategory} className="space-y-1.5">
            <div className="flex flex-col sm:flex-row gap-1.5">
              <input
                type="text"
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder="項目名（例: 🔴 ポケモン赤緑）"
                className="border border-gray-300 bg-white px-2.5 py-1.5 flex-1 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <select
                value={newCategorySeries}
                onChange={(e) => setNewCategorySeries(e.target.value as SeriesOption)}
                className="border border-gray-300 bg-white px-2.5 py-1.5 rounded-lg text-xs font-bold text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500 shrink-0"
              >
                {SERIES_OPTIONS.map((series) => (
                  <option key={series} value={series}>
                    {series}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="bg-blue-600 text-white font-bold text-xs px-4 py-1.5 rounded-lg hover:bg-blue-700 transition-colors shrink-0 cursor-pointer"
              >
                項目を追加
              </button>
            </div>

            <input
              type="text"
              value={newCategoryKeywords}
              onChange={(e) => setNewCategoryKeywords(e.target.value)}
              placeholder="自動判定キーワード（カンマ区切り・任意 例: 赤緑, ポケモン赤, ポケットモンスター 緑）"
              className="w-full border border-gray-300 bg-white px-2.5 py-1 rounded-lg text-[11px] focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </form>

          <div className="space-y-1.5 pt-0.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-bold text-gray-600">
                登録済み項目一覧（{categories.length}件・枠内スクロール可）
              </div>
              <button
                type="button"
                onClick={() => setIsCategoryListOpen((prev) => !prev)}
                className="bg-white hover:bg-gray-100 text-gray-700 font-bold text-[11px] px-2.5 py-1 rounded-lg border border-gray-300 transition-colors shrink-0 cursor-pointer"
              >
                {isCategoryListOpen ? '▲ 一覧を閉じる' : '▼ 一覧を開く'}
              </button>
            </div>

            {isCategoryListOpen && (
              <div className="bg-white border border-gray-200 rounded-lg max-h-72 overflow-y-auto divide-y divide-gray-100">
                {categories.map((cat) => {
                  const isEditing = editingCategory === cat;
                  const isKwPanelOpen = openKeywordsCategory === cat;
                  const currentSeries = seriesMap[cat] || 'その他';
                  const currentKeywords = categoryKeywords[cat] || [];

                  return (
                    <div key={cat} className="px-2.5 py-1.5 flex flex-col gap-1.5">
                      {isEditing ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={editingCategoryName}
                            onChange={(e) => setEditingCategoryName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleConfirmRenameCategory(cat);
                              } else if (e.key === 'Escape') {
                                setEditingCategory(null);
                              }
                            }}
                            autoFocus
                            className="border border-blue-400 rounded px-2 py-0.5 text-xs font-bold flex-1 min-w-0 focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                          <button
                            type="button"
                            onClick={() => handleConfirmRenameCategory(cat)}
                            className="bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-bold px-2 py-0.5 rounded shrink-0 cursor-pointer"
                          >
                            確定
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingCategory(null)}
                            className="bg-gray-100 hover:bg-gray-200 text-gray-600 text-[10px] font-bold px-2 py-0.5 rounded shrink-0 cursor-pointer"
                          >
                            取消
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                          <div className="min-w-0 flex-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            <span className="text-xs font-bold text-gray-800 truncate">{cat}</span>
                            <span className="text-[10px] text-gray-400 truncate">
                              {currentKeywords.length > 0
                                ? `[${currentKeywords.join(', ')}]`
                                : '[キーワードなし]'}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1 shrink-0">
                            <select
                              aria-label={`${cat} のシリーズ別分類`}
                              value={currentSeries}
                              onChange={(e) => handleSeriesChange(cat, e.target.value)}
                              className="border border-gray-300 bg-gray-50 hover:bg-white px-1.5 py-0.5 rounded text-[10px] font-bold text-gray-700 focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer"
                            >
                              {SERIES_OPTIONS.map((series) => (
                                <option key={series} value={series}>
                                  {series}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => toggleKeywordsPanel(cat)}
                              className={`text-[10px] font-bold px-2 py-0.5 rounded border transition-colors cursor-pointer ${
                                isKwPanelOpen
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
                              }`}
                            >
                              🔑 キーワード ({currentKeywords.length})
                            </button>
                            <button
                              type="button"
                              onClick={() => startRenameCategory(cat)}
                              className="bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold px-2 py-0.5 rounded transition-colors cursor-pointer"
                            >
                              ✏️ 名前変更
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteCategory(cat)}
                              className="bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 text-[10px] font-bold px-2 py-0.5 rounded transition-colors cursor-pointer"
                            >
                              🗑️ 削除
                            </button>
                          </div>
                        </div>
                      )}

                      {isKwPanelOpen && (
                        <div className="bg-emerald-50/50 border border-emerald-200 rounded-md p-2 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1">
                            {currentKeywords.length === 0 ? (
                              <span className="text-[10px] text-gray-400">
                                登録キーワードはありません
                              </span>
                            ) : (
                              currentKeywords.map((kw, idx) => {
                                const isRenamingThis =
                                  renamingKeyword?.category === cat &&
                                  renamingKeyword?.index === idx;
                                return isRenamingThis ? (
                                  <span
                                    key={`${cat}_kw_edit_${idx}`}
                                    className="inline-flex items-center gap-1 bg-white border border-emerald-400 rounded px-1.5 py-0.5"
                                  >
                                    <input
                                      type="text"
                                      value={renamingKeyword.value}
                                      onChange={(e) =>
                                        setRenamingKeyword({
                                          ...renamingKeyword,
                                          value: e.target.value,
                                        })
                                      }
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          handleConfirmRenameKeyword();
                                        } else if (e.key === 'Escape') {
                                          setRenamingKeyword(null);
                                        }
                                      }}
                                      autoFocus
                                      className="text-[10px] font-bold w-24 focus:outline-none"
                                    />
                                    <button
                                      type="button"
                                      onClick={handleConfirmRenameKeyword}
                                      className="text-[10px] font-bold text-emerald-700 hover:underline cursor-pointer"
                                    >
                                      確定
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setRenamingKeyword(null)}
                                      className="text-[10px] text-gray-400 hover:underline cursor-pointer"
                                    >
                                      取消
                                    </button>
                                  </span>
                                ) : (
                                  <span
                                    key={`${cat}_kw_${idx}`}
                                    className="inline-flex items-center gap-1 bg-white border border-emerald-200 text-gray-800 text-[10px] font-bold px-2 py-0.5 rounded-full"
                                  >
                                    <span>{kw}</span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setRenamingKeyword({
                                          category: cat,
                                          index: idx,
                                          value: kw,
                                        })
                                      }
                                      title="キーワードの名称変更"
                                      className="text-amber-700 hover:text-amber-900 cursor-pointer"
                                    >
                                      ✏️
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteKeywordFromCategory(cat, idx)}
                                      title="キーワードを削除"
                                      className="text-red-500 hover:text-red-700 font-bold cursor-pointer"
                                    >
                                      ✕
                                    </button>
                                  </span>
                                );
                              })
                            )}
                          </div>

                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={addKeywordText}
                              onChange={(e) => setAddKeywordText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleAddKeywordToCategory(cat);
                                }
                              }}
                              placeholder="キーワードを追加（複数可: ワード1, ワード2）"
                              className="border border-emerald-300 bg-white rounded px-2 py-0.5 text-[11px] flex-1 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                            />
                            <button
                              type="button"
                              onClick={() => handleAddKeywordToCategory(cat)}
                              className="bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold px-2.5 py-1 rounded shrink-0 cursor-pointer"
                            >
                              追加
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* 4. ローカル保存済みデータ一覧（ワンボタン開閉対応） */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-gray-900">
                ローカル保存済みデータ一覧（{archives.length}件）
              </h2>
              <p className="text-xs text-gray-500">
                dataフォルダに実ファイルとして保存されているデータです。プルダウンから表示項目（カテゴリ）を個別に変更できます。
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsSavedListOpen((prev) => !prev)}
              className="bg-gray-100 hover:bg-gray-200 text-gray-800 font-bold text-xs px-3.5 py-2 rounded-lg border border-gray-300 transition-colors shrink-0 cursor-pointer"
            >
              {isSavedListOpen ? '▲ 一覧を閉じる' : '▼ 一覧を開く'}
            </button>
          </div>

          {isSavedListOpen && (
            <>
              {loading ? (
                <div className="text-center py-8 text-gray-400 text-sm">読み込み中...</div>
              ) : (
                <div className="border border-gray-200 rounded-xl overflow-hidden divide-y">
                  {archives.map((item) => (
                    <div
                      key={item.videoId}
                      className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white hover:bg-gray-50 transition-colors"
                    >
                      <div className="flex items-center gap-3 flex-1 min-w-0">
                        <img
                          src={`https://i.ytimg.com/vi/${item.videoId}/mqdefault.jpg`}
                          alt={item.title}
                          className="w-24 aspect-video object-cover rounded shrink-0 bg-gray-900"
                        />
                        <div className="space-y-1 min-w-0">
                          <h3 className="text-xs font-bold text-gray-800 line-clamp-2">
                            {item.title}
                          </h3>
                          <div className="flex items-center gap-3 text-[10px] text-gray-400 font-mono">
                            <span>ID: {item.videoId}</span>
                            {item.updatedAt && (
                              <span>更新: {new Date(item.updatedAt).toLocaleString('ja-JP')}</span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs text-gray-500 font-bold">項目:</span>
                        <select
                          value={item.category || ''}
                          onChange={(e) => handleCategoryChange(item.videoId, e.target.value)}
                          className="border border-gray-300 bg-white px-3 py-1.5 rounded-lg text-xs font-bold text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        >
                          <option value="">（自動判定に任せる）</option>
                          {categories.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </section>

        {/* 5. 自動巡回ワークフローの直近履歴（最下部へ配置） */}
        <section className="bg-amber-50/60 border border-amber-200 rounded-xl p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold text-amber-950 flex items-center gap-1.5">
                <span>⏰</span>
                <span>
                  {isFiveAmFiltered ? '5時巡回の実行履歴' : '自動巡回ワークフローの直近履歴'}
                </span>
              </h2>
              <p className="text-[11px] text-amber-800">
                開始時刻（JST）・完遂状況・不足情報やエラーの有無（枠内スクロール可）
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={fetchFiveAmRuns}
                disabled={loadingFiveAm}
                className="text-[11px] font-bold bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
              >
                {loadingFiveAm ? '更新中...' : '🔄 更新'}
              </button>
              <a
                href={fiveAmActionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] font-bold text-amber-900 underline px-1.5 py-1"
              >
                GitHubログ ↗
              </a>
            </div>
          </div>

          {fiveAmError ? (
            <div className="bg-white border border-red-200 text-red-700 rounded-lg p-2.5 text-xs space-y-0.5">
              <p className="font-bold">⚠️ {fiveAmError}</p>
              <p className="text-[11px] text-gray-500">
                プライベートリポジトリの場合は環境変数 <code className="font-mono">GITHUB_TOKEN</code> を設定するか、右上の「GitHubログ」から直接確認してください。
              </p>
            </div>
          ) : loadingFiveAm && fiveAmRuns.length === 0 ? (
            <div className="bg-white border border-amber-200 rounded-lg p-3 text-xs text-gray-500">
              履歴を読み込み中...
            </div>
          ) : fiveAmRuns.length === 0 ? (
            <div className="bg-white border border-amber-200 rounded-lg p-3 text-xs text-gray-500">
              表示できる実行履歴が見つかりませんでした。
            </div>
          ) : (
            <div className="bg-white border border-amber-200 rounded-lg max-h-56 overflow-y-auto divide-y divide-amber-100">
              {fiveAmRuns.map((run) => (
                <div
                  key={run.id}
                  className="px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-gray-900 text-[11px]">
                        開始: {formatDateTimeJp(run.startedAt)}
                      </span>
                      <span className="font-mono text-[10px] text-gray-400">
                        #{run.runNumber} ({run.event})
                      </span>
                      {run.completedNormally ? (
                        <span className="bg-emerald-100 text-emerald-800 font-bold text-[10px] px-2 py-0.5 rounded-full">
                          ✅ 完遂（不足情報なし）
                        </span>
                      ) : run.status !== 'completed' ? (
                        <span className="bg-blue-100 text-blue-800 font-bold text-[10px] px-2 py-0.5 rounded-full">
                          ⏳ 進行中・未完遂
                        </span>
                      ) : (
                        <span className="bg-red-100 text-red-700 font-bold text-[10px] px-2 py-0.5 rounded-full">
                          ⚠️ 未完遂・要確認
                        </span>
                      )}
                    </div>

                    {run.missingInfoNotes.length > 0 && (
                      <ul className="text-[10px] text-red-700 bg-red-50/80 border border-red-100 rounded px-2 py-1 space-y-0.5">
                        {run.missingInfoNotes.map((note, idx) => (
                          <li key={idx}>・{note}</li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <a
                    href={run.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] font-bold text-blue-600 hover:underline shrink-0 self-end sm:self-center"
                  >
                    詳細ログ ↗
                  </a>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}