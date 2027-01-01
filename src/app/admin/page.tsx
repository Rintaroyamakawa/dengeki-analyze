'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import Link from 'next/link';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_CATEGORY_KEYWORDS,
  DEFAULT_SERIES_MAP,
  SERIES_OPTIONS,
  createMultiCategoryClassifier,
  normalizeLegacyCategoryName as normalizeCategoryName,
} from '@/lib/categoryClassifier';
import type {
  AnnouncementCategory,
  AnnouncementItem,
  ArchiveItem,
  SeriesOption,
} from '@/types/archive';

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

type NoticeState = {
  text: string;
  tone: 'success' | 'error';
} | null;

const DEFAULT_CHANNEL_ID = '@DengekiNico';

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
  const [manualAssignments, setManualAssignments] = useState<Record<string, string>>({});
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

  // 📂 開閉＆絞り込みステート
  const [isCategoryListOpen, setIsCategoryListOpen] = useState(true);
  const [isSavedListOpen, setIsSavedListOpen] = useState(true);
  const [savedListQuery, setSavedListQuery] = useState('');

  // 📢 おしらせ管理ステート
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [isAnnouncementsOpen, setIsAnnouncementsOpen] = useState(true);
  const [editingAnnouncementId, setEditingAnnouncementId] = useState<string | null>(
    null
  );
  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementBody, setAnnouncementBody] = useState('');
  const [announcementCategory, setAnnouncementCategory] =
    useState<AnnouncementCategory>('update');
  const [announcementPinned, setAnnouncementPinned] = useState(false);
  const [isSavingAnnouncement, setIsSavingAnnouncement] = useState(false);
  const [pushingAnnouncementId, setPushingAnnouncementId] = useState<string | null>(
    null
  );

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
  const [notice, setNotice] = useState<NoticeState>(null);
  const noticeTimerRef = useRef<number | null>(null);

  const showNotice = useCallback((text: string, tone: 'success' | 'error' = 'success') => {
    setNotice({ text, tone });
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice(null);
      noticeTimerRef.current = null;
    }, 4500);
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/announcements', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { announcements?: AnnouncementItem[] } | null) => {
        if (cancelled) return;
        if (Array.isArray(json?.announcements)) {
          setAnnouncements(json.announcements);
        }
      })
      .catch((err) => console.error('おしらせ一覧の取得に失敗しました:', err));
    return () => {
      cancelled = true;
    };
  }, []);

  const resetAnnouncementForm = useCallback(() => {
    setEditingAnnouncementId(null);
    setAnnouncementTitle('');
    setAnnouncementBody('');
    setAnnouncementCategory('update');
    setAnnouncementPinned(false);
  }, []);

  const handleSaveAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = announcementTitle.trim();
    const body = announcementBody.trim();
    if (!title || !body) {
      showNotice('タイトルと本文を両方入力してください', 'error');
      return;
    }
    setIsSavingAnnouncement(true);
    try {
      const res = await fetch('/api/announcements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(editingAnnouncementId ? { id: editingAnnouncementId } : {}),
          title,
          body,
          category: announcementCategory,
          pinned: announcementPinned,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        announcements?: AnnouncementItem[];
      } | null;
      if (!res.ok || !json?.ok) {
        showNotice(json?.error || 'おしらせの保存に失敗しました', 'error');
        return;
      }
      if (Array.isArray(json.announcements)) {
        setAnnouncements(json.announcements);
      }
      showNotice(
        editingAnnouncementId
          ? 'おしらせを更新しました！「🐙 GitHub更新」を押すと公開サイトへ反映されます'
          : 'おしらせを追加しました！「🐙 GitHub更新」を押すと公開サイトへ反映されます'
      );
      resetAnnouncementForm();
    } catch {
      showNotice('おしらせ保存中に通信エラーが発生しました', 'error');
    } finally {
      setIsSavingAnnouncement(false);
    }
  };

  const handleEditAnnouncement = (item: AnnouncementItem) => {
    setEditingAnnouncementId(item.id);
    setAnnouncementTitle(item.title);
    setAnnouncementBody(item.body);
    setAnnouncementCategory(item.category);
    setAnnouncementPinned(Boolean(item.pinned));
    setIsAnnouncementsOpen(true);
  };

  const handleDeleteAnnouncement = async (item: AnnouncementItem) => {
    if (!window.confirm(`おしらせ「${item.title}」を削除しますか？`)) {
      return;
    }
    try {
      const res = await fetch(
        `/api/announcements?id=${encodeURIComponent(item.id)}`,
        { method: 'DELETE' }
      );
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        announcements?: AnnouncementItem[];
      } | null;
      if (!res.ok || !json?.ok) {
        showNotice(json?.error || 'おしらせの削除に失敗しました', 'error');
        return;
      }
      if (Array.isArray(json.announcements)) {
        setAnnouncements(json.announcements);
      }
      if (editingAnnouncementId === item.id) {
        resetAnnouncementForm();
      }
      showNotice('おしらせを削除しました！「🐙 GitHub更新」で公開サイトへ反映できます');
    } catch {
      showNotice('おしらせ削除中に通信エラーが発生しました', 'error');
    }
  };

  const handlePushAnnouncement = async (item: AnnouncementItem) => {
    const confirmMsg = item.pushedAt
      ? `「${item.title}」はすでにプッシュ配信済みです。もう一度「アップデート通知」ONのユーザーへ送信しますか？`
      : `「${item.title}」を、「アップデート・おしらせ通知」をオンにしているユーザーへプッシュ配信しますか？\n※ 先に「🐙 GitHub更新」で公開サイトへ反映してから送るのがおすすめです。`;
    if (!window.confirm(confirmMsg)) {
      return;
    }
    setPushingAnnouncementId(item.id);
    try {
      const res = await fetch('/api/push/announcement', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        totalMatched?: number;
        sent?: number;
        failed?: number;
        announcements?: AnnouncementItem[];
      } | null;
      if (!res.ok || !json?.ok) {
        showNotice(json?.error || 'アップデート通知の配信に失敗しました', 'error');
        return;
      }
      if (Array.isArray(json.announcements)) {
        setAnnouncements(json.announcements);
      }
      showNotice(
        `アップデート通知を配信しました（送信成功: ${json.sent ?? 0} / 対象: ${json.totalMatched ?? 0}件）`
      );
    } catch {
      showNotice('アップデート通知の配信中に通信エラーが発生しました', 'error');
    } finally {
      setPushingAnnouncementId(null);
    }
  };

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
    ): Promise<{ ok: boolean; error?: string }> => {
      const uniqueCats = Array.from(new Set(nextCategories.map(normalizeCategoryName)));
      const cleanManual: Record<string, string> = {};
      for (const [vid, cat] of Object.entries(nextManualAssignments)) {
        const trimmed = normalizeCategoryName(cat || '');
        if (vid.trim() && trimmed) {
          cleanManual[vid.trim()] = trimmed;
        }
      }

      try {
        localStorage.setItem('custom_categories', JSON.stringify(uniqueCats));
        localStorage.setItem('category_series_map', JSON.stringify(nextSeriesMap));
        localStorage.setItem('manual_assignments', JSON.stringify(cleanManual));
        localStorage.setItem('category_keywords', JSON.stringify(nextKeywords));
      } catch {
        // ignore storage errors
      }

      try {
        const res = await fetch('/api/category-config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            categories: uniqueCats,
            seriesMap: nextSeriesMap,
            manualAssignments: cleanManual,
            categoryKeywords: nextKeywords,
          }),
        });
        if (!res.ok) {
          const errJson = await res.json().catch(() => null);
          const errMsg = errJson?.error || `HTTP ${res.status}`;
          console.error('設定ファイル保存エラー:', res.status, errMsg);
          return { ok: false, error: errMsg };
        }
        return { ok: true };
      } catch (e: unknown) {
        const errMsg = e instanceof Error ? e.message : '通信エラー';
        console.error('設定ファイル保存エラー:', e);
        return { ok: false, error: errMsg };
      }
    },
    []
  );

  const fetchArchives = useCallback(async () => {
    try {
      const res = await fetch('/api/data', { cache: 'no-store' });
      if (res.ok) {
        const list = (await res.json()) as ArchiveItem[];
        setArchives(Array.isArray(list) ? list : []);
        return Array.isArray(list) ? list : [];
      }
    } catch (e) {
      console.error('データ取得エラー:', e);
    } finally {
      setLoading(false);
    }
    return [];
  }, []);

  const loadConfigFromServer = useCallback(async () => {
    try {
      const cfgRes = await fetch('/api/category-config', { cache: 'no-store' });
      if (cfgRes.ok) {
        // category-config.json を唯一の正解（Single Source of Truth）としてそのまま採用し、
        // 古い localStorage による削除済み項目・解除済み手動設定の復活を防ぐ
        const serverCfg = await cfgRes.json();
        const nextCategories: string[] = Array.isArray(serverCfg.categories)
          ? Array.from(
              new Set(
                serverCfg.categories
                  .filter((c: unknown): c is string => typeof c === 'string')
                  .map(normalizeCategoryName)
                  .filter(Boolean)
              )
            )
          : [...DEFAULT_CATEGORIES];

        const nextSeriesMap: Record<string, string> = {};
        if (serverCfg.seriesMap && typeof serverCfg.seriesMap === 'object') {
          for (const [k, v] of Object.entries(serverCfg.seriesMap as Record<string, unknown>)) {
            if (typeof v === 'string') {
              nextSeriesMap[normalizeCategoryName(k)] = v;
            }
          }
        }
        nextCategories.forEach((cat) => {
          if (!nextSeriesMap[cat]) {
            nextSeriesMap[cat] = DEFAULT_SERIES_MAP[cat] || 'その他';
          }
        });

        const nextManual: Record<string, string> = {};
        if (serverCfg.manualAssignments && typeof serverCfg.manualAssignments === 'object') {
          for (const [k, v] of Object.entries(
            serverCfg.manualAssignments as Record<string, unknown>
          )) {
            if (typeof v === 'string' && v.trim()) {
              nextManual[k.trim()] = normalizeCategoryName(v);
            }
          }
        }

        const nextKeywords: Record<string, string[]> = {};
        if (serverCfg.categoryKeywords && typeof serverCfg.categoryKeywords === 'object') {
          for (const [k, v] of Object.entries(
            serverCfg.categoryKeywords as Record<string, unknown>
          )) {
            if (Array.isArray(v)) {
              nextKeywords[normalizeCategoryName(k)] = Array.from(
                new Set(
                  v
                    .filter((kw): kw is string => typeof kw === 'string')
                    .map((kw) => kw.trim())
                    .filter(Boolean)
                )
              );
            }
          }
        }

        setCategories(nextCategories);
        setSeriesMap(nextSeriesMap);
        setManualAssignments(nextManual);
        setCategoryKeywords(nextKeywords);

        try {
          localStorage.setItem('custom_categories', JSON.stringify(nextCategories));
          localStorage.setItem('category_series_map', JSON.stringify(nextSeriesMap));
          localStorage.setItem('manual_assignments', JSON.stringify(nextManual));
          localStorage.setItem('category_keywords', JSON.stringify(nextKeywords));
        } catch {
          // ignore
        }
        return true;
      }
    } catch (e) {
      console.error('サーバー設定の読み込み失敗:', e);
    }
    return false;
  }, []);

  useEffect(() => {
    const init = async () => {
      const loadedFromServer = await loadConfigFromServer();
      if (!loadedFromServer) {
        // サーバー未応答時のみ localStorage へフォールバック
        try {
          const savedCategories = localStorage.getItem('custom_categories');
          if (savedCategories) {
            const parsed = JSON.parse(savedCategories);
            if (Array.isArray(parsed) && parsed.length > 0) {
              setCategories(
                Array.from(
                  new Set(
                    parsed
                      .filter((c): c is string => typeof c === 'string')
                      .map(normalizeCategoryName)
                  )
                )
              );
            }
          }
          const savedSeriesMap = localStorage.getItem('category_series_map');
          if (savedSeriesMap) {
            setSeriesMap({ ...DEFAULT_SERIES_MAP, ...JSON.parse(savedSeriesMap) });
          }
          const savedAssignments = localStorage.getItem('manual_assignments');
          if (savedAssignments) {
            setManualAssignments(JSON.parse(savedAssignments));
          }
          const savedKeywords = localStorage.getItem('category_keywords');
          if (savedKeywords) {
            setCategoryKeywords({ ...DEFAULT_CATEGORY_KEYWORDS, ...JSON.parse(savedKeywords) });
          }
        } catch (e) {
          console.error(e);
        }
      }

      const savedChannel = localStorage.getItem('sync_channel_input');
      if (savedChannel && (savedChannel.startsWith('UC') || savedChannel.startsWith('@'))) {
        setChannelInput(savedChannel);
      }
      await fetchArchives();
      await fetchFiveAmRuns();
    };
    init();
  }, [loadConfigFromServer, fetchArchives, fetchFiveAmRuns]);

  // 現在の設定での自動判定プレビュー（複数カテゴリ対応）
  const classifyVideoCategories = useMemo(
    () =>
      createMultiCategoryClassifier({
        categories,
        seriesMap,
        manualAssignments,
        categoryKeywords,
      }),
    [categories, seriesMap, manualAssignments, categoryKeywords]
  );

  const visibleArchives = useMemo(() => {
    const q = savedListQuery.trim().toLowerCase();
    if (!q) return archives;
    return archives.filter((item) => {
      const matchedCats = classifyVideoCategories(item.videoId, item.title);
      return (
        item.title.toLowerCase().includes(q) ||
        item.videoId.toLowerCase().includes(q) ||
        matchedCats.some((c) => c.toLowerCase().includes(q))
      );
    });
  }, [archives, savedListQuery, classifyVideoCategories]);

  const handleGitPush = async () => {
    setIsPushing(true);
    setStatusText('設定を保存中...');
    try {
      const saveResult = await persistConfig(
        categories,
        seriesMap,
        manualAssignments,
        categoryKeywords
      );
      if (!saveResult.ok) {
        throw new Error(`設定の保存に失敗しました: ${saveResult.error || '不明なエラー'}`);
      }

      setStatusText('GitHubと同期・プッシュ中...');
      const res = await fetch('/api/git-push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const result = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        pushed?: boolean;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(result.error || 'GitHubへのプッシュに失敗しました');
      }

      // リモートの auto-sync 取り込み分を管理画面の一覧にも即反映
      await Promise.all([loadConfigFromServer(), fetchArchives()]);

      const doneMsg =
        result.message || 'GitHubへの更新が完了しました（Vercelの反映をお待ちください）';
      setStatusText(doneMsg);
      showNotice(doneMsg, 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'GitHub更新エラーが発生しました';
      setStatusText(`エラー: ${msg}`);
      showNotice(`GitHub更新に失敗しました: ${msg}`, 'error');
    } finally {
      setIsPushing(false);
    }
  };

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
      showNotice(msg, 'error');
    } finally {
      setIsSyncing(false);
    }
  };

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
      showNotice(
        '新着の未収集配信はありませんでした！（先に「チャンネルを同期する」を押してみてください）'
      );
      return;
    }

    setIsCollecting(true);
    let successCount = 0;
    let finishedCount = 0;
    const total = targetUncollected.length;
    const succeededIds = new Set<string>();

    // ローカル一括収集を2件並列で実行して待ち時間を約半分に短縮
    const CONCURRENCY = 2;
    for (let i = 0; i < total; i += CONCURRENCY) {
      const batch = targetUncollected.slice(i, i + CONCURRENCY);
      setStatusText(
        `自動収集中 (${Math.min(i + 1, total)}〜${Math.min(i + batch.length, total)}/${total}): ${batch[0].title}`
      );
      await Promise.all(
        batch.map(async (video) => {
          try {
            await analyzeAndSaveVideo(video.videoId, video.publishedAt);
            successCount += 1;
            succeededIds.add(video.videoId);
          } catch (e) {
            console.error(`${video.videoId} 収集失敗:`, e);
          } finally {
            finishedCount += 1;
            setStatusText(`自動収集中 (${finishedCount}/${total})...`);
          }
        })
      );
    }

    await fetchArchives();
    setUncollectedVideos((prev) =>
      prev.filter((v) => !succeededIds.has(v.videoId))
    );

    setStatusText(`完了！（${successCount}/${total}件保存完了。GitHubへ自動反映中...）`);
    try {
      const pushRes = await fetch('/api/git-push', { method: 'POST' });
      const pushJson = (await pushRes.json().catch(() => ({}))) as {
        message?: string;
        error?: string;
      };
      if (pushRes.ok) {
        await fetchArchives();
        setStatusText(`完了！（${successCount}/${total}件の保存とGitHub同期が完了）`);
        showNotice(`${successCount}件の収集 ＆ GitHubへの自動反映が完了しました！`);
      } else {
        const errMsg = pushJson.error || 'GitHub自動プッシュ失敗';
        setStatusText(`${successCount}/${total}件保存済み（GitHub反映エラー: ${errMsg}）`);
        showNotice(
          `${successCount}件保存しましたが、GitHubへの反映に失敗しました。右上の「GitHub更新」をお試しください。`,
          'error'
        );
      }
    } catch (pushErr) {
      console.error('Git自動プッシュエラー:', pushErr);
      setStatusText(`${successCount}/${total}件保存済み（GitHub自動反映で通信エラー）`);
      showNotice(
        `${successCount}件保存しましたが、GitHub自動反映に失敗しました。右上の「GitHub更新」をお試しください。`,
        'error'
      );
    } finally {
      setIsCollecting(false);
    }
  };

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

    setStatusText('完了！（個別保存完了。GitHubへ自動反映中...）');
    try {
      const pushRes = await fetch('/api/git-push', { method: 'POST' });
      const pushJson = (await pushRes.json().catch(() => ({}))) as { error?: string };
      if (pushRes.ok) {
        setStatusText(`完了！（${successCount}/${lines.length}件をJSON保存＆GitHub同期しました）`);
        showNotice(`${successCount}件の個別データを収集・GitHub反映しました！`);
      } else {
        setStatusText(
          `${successCount}/${lines.length}件保存済み（GitHub反映エラー: ${pushJson.error || '不明'}）`
        );
        showNotice(
          `${successCount}件保存しましたが、GitHubへの反映に失敗しました。右上の「GitHub更新」をお試しください。`,
          'error'
        );
      }
    } catch (e) {
      console.error('Git自動プッシュエラー:', e);
      setStatusText(`${successCount}/${lines.length}件保存済み（GitHub反映で通信エラー）`);
      showNotice(`${successCount}件保存しましたが、GitHub反映は手動でお試しください。`, 'error');
    } finally {
      setIsCollecting(false);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = normalizeCategoryName(newCategoryName);
    if (!trimmed) return;
    if (categories.includes(trimmed)) {
      showNotice('すでに存在する項目です', 'error');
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
    const res = await persistConfig(
      updatedCategories,
      updatedSeriesMap,
      manualAssignments,
      updatedKeywords
    );
    if (!res.ok) {
      showNotice(`保存に失敗しました: ${res.error}`, 'error');
      return;
    }

    setNewCategoryName('');
    setNewCategoryKeywords('');
    showNotice(`「${trimmed}」を追加しました！（公開するには右上の「GitHub更新」を押してください）`);
  };

  const handleSeriesChange = async (cat: string, nextSeries: string) => {
    const updatedSeriesMap = {
      ...seriesMap,
      [cat]: nextSeries,
    };
    setSeriesMap(updatedSeriesMap);
    const res = await persistConfig(
      categories,
      updatedSeriesMap,
      manualAssignments,
      categoryKeywords
    );
    if (!res.ok) {
      showNotice(`保存に失敗しました: ${res.error}`, 'error');
      return;
    }
    showNotice(`「${cat}」の分類を「${nextSeries}」に変更しました！`);
  };

  const toggleKeywordsPanel = (cat: string) => {
    setEditingCategory(null);
    setRenamingKeyword(null);
    setAddKeywordText('');
    setOpenKeywordsCategory((prev) => (prev === cat ? null : cat));
  };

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
    const res = await persistConfig(
      categories,
      seriesMap,
      manualAssignments,
      updatedKeywords
    );
    if (!res.ok) {
      showNotice(`保存に失敗しました: ${res.error}`, 'error');
      return;
    }
    showNotice(`「${cat}」にキーワードを追加しました！（GitHub更新で公開反映）`);
  };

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
    const res = await persistConfig(
      categories,
      seriesMap,
      manualAssignments,
      updatedKeywords
    );
    if (!res.ok) {
      showNotice(`保存に失敗しました: ${res.error}`, 'error');
      return;
    }
    showNotice(`「${category}」のキーワードを更新しました！（GitHub更新で公開反映）`);
  };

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
    const res = await persistConfig(
      categories,
      seriesMap,
      manualAssignments,
      updatedKeywords
    );
    if (!res.ok) {
      showNotice(`保存に失敗しました: ${res.error}`, 'error');
      return;
    }
    showNotice(`「${cat}」からキーワードを削除しました！（GitHub更新で公開反映）`);
  };

  const startRenameCategory = (cat: string) => {
    setOpenKeywordsCategory(null);
    setRenamingKeyword(null);
    setEditingCategory(cat);
    setEditingCategoryName(cat);
  };

  const handleConfirmRenameCategory = async (oldName: string) => {
    const trimmed = normalizeCategoryName(editingCategoryName);
    if (!trimmed) {
      showNotice('項目名を入力してください', 'error');
      return;
    }
    if (trimmed === oldName) {
      setEditingCategory(null);
      return;
    }
    if (categories.includes(trimmed)) {
      showNotice('すでに存在する項目名です', 'error');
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

    const updatedManual: Record<string, string> = {};
    for (const [vid, cat] of Object.entries(manualAssignments)) {
      updatedManual[vid] = cat === oldName ? trimmed : cat;
    }

    setCategories(updatedCategories);
    setSeriesMap(updatedSeriesMap);
    setCategoryKeywords(updatedKeywords);
    setManualAssignments(updatedManual);
    const res = await persistConfig(
      updatedCategories,
      updatedSeriesMap,
      updatedManual,
      updatedKeywords
    );
    if (!res.ok) {
      showNotice(`保存に失敗しました: ${res.error}`, 'error');
      return;
    }

    setEditingCategory(null);
    setEditingCategoryName('');
    showNotice(`「${oldName}」を「${trimmed}」に変更しました！`);
  };

  const handleDeleteCategory = async (targetCat: string) => {
    if (
      !confirm(
        `項目「${targetCat}」を削除しますか？（この項目が手動設定されていた配信は自動判定に戻ります）`
      )
    ) {
      return;
    }

    const updatedCategories = categories.filter((c) => c !== targetCat);
    const updatedSeriesMap: Record<string, string> = { ...seriesMap };
    delete updatedSeriesMap[targetCat];

    const updatedKeywords: Record<string, string[]> = { ...categoryKeywords };
    delete updatedKeywords[targetCat];

    const updatedManual: Record<string, string> = {};
    for (const [vid, cat] of Object.entries(manualAssignments)) {
      if (cat !== targetCat) {
        updatedManual[vid] = cat;
      }
    }

    if (editingCategory === targetCat) {
      setEditingCategory(null);
      setEditingCategoryName('');
    }
    if (openKeywordsCategory === targetCat) {
      setOpenKeywordsCategory(null);
    }

    setCategories(updatedCategories);
    setSeriesMap(updatedSeriesMap);
    setCategoryKeywords(updatedKeywords);
    setManualAssignments(updatedManual);
    const res = await persistConfig(
      updatedCategories,
      updatedSeriesMap,
      updatedManual,
      updatedKeywords
    );
    if (!res.ok) {
      showNotice(`保存に失敗しました: ${res.error}`, 'error');
      return;
    }

    showNotice(`項目「${targetCat}」を削除しました！`);
  };

  const handleCategoryChange = async (videoId: string, newCat: string) => {
    const normalizedCat = newCat ? normalizeCategoryName(newCat) : '';
    const updatedManual: Record<string, string> = { ...manualAssignments };
    if (normalizedCat) {
      updatedManual[videoId] = normalizedCat;
    } else {
      delete updatedManual[videoId];
    }

    setManualAssignments(updatedManual);
    const res = await persistConfig(
      categories,
      seriesMap,
      updatedManual,
      categoryKeywords
    );
    if (!res.ok) {
      showNotice(`保存に失敗しました: ${res.error}`, 'error');
      return;
    }
    showNotice(
      normalizedCat
        ? `項目を「${normalizedCat}」に手動固定しました！`
        : '自動判定に戻しました！'
    );
  };

  return (
    <main className="min-h-screen bg-nico-base text-nico-navy font-sans pb-20">
      <header className="bg-nico-base/95 backdrop-blur-xs border-b border-nico-navy/15 sticky top-0 z-30">
        <div className="max-w-4xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <h1 className="font-heading font-normal text-lg sm:text-xl tracking-wide text-nico-navy">
            ローカルデータ収集ダッシュボード
          </h1>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleGitPush}
              disabled={isPushing || isSyncing || isCollecting}
              className="nico-btn-cta text-xs font-extrabold bg-nico-coral hover:bg-nico-coral/90 disabled:opacity-50 text-nico-navy px-3.5 py-1.5 rounded-lg transition-colors cursor-pointer"
            >
              {isPushing ? 'GitHub更新中...' : '🐙 GitHub更新'}
            </button>
            <Link
              href="/"
              className="nico-btn-soft text-xs font-bold bg-nico-main/60 hover:bg-nico-main text-nico-navy border border-nico-navy/15 px-3 py-1.5 rounded-lg transition-colors"
            >
              🏠 サイトに戻る
            </Link>
          </div>
        </div>
      </header>

      <div className="max-w-4xl mx-auto px-4 pt-6 space-y-6">
        {notice && (
          <div
            role="status"
            className={`p-3 rounded-xl text-xs sm:text-sm font-bold border ${
              notice.tone === 'error'
                ? 'bg-nico-coral/15 border-nico-coral/40 text-nico-navy'
                : 'bg-nico-sub/45 border-nico-navy/20 text-nico-navy'
            }`}
          >
            {notice.tone === 'error' ? '⚠️ ' : '✨ '}
            {notice.text}
          </div>
        )}

        {/* 📢 おしらせ作成・管理（公開サイト「通知 → おしらせ」へ掲載） */}
        <section className="bg-nico-main/50 border border-nico-navy/15 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <h2 className="text-sm font-extrabold text-nico-navy flex items-center gap-1.5">
                <span>📢</span>
                <span>おしらせ管理（公開サイト「設定 → 通知・おしらせ」）</span>
                <span className="font-mono text-[11px] bg-nico-base border border-nico-navy/15 px-2 py-0.5 rounded-full">
                  {announcements.length}件
                </span>
              </h2>
              <p className="text-xs text-nico-navy/75">
                アップデート情報やメンテ告知をここで書いて保存し、右上の「🐙 GitHub更新」で公開サイトへ反映できます。
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsAnnouncementsOpen((v) => !v)}
              className="bg-nico-base hover:bg-nico-sub/40 text-nico-navy font-bold text-xs px-3 py-1.5 rounded-lg border border-nico-navy/20 transition-colors cursor-pointer"
            >
              {isAnnouncementsOpen ? '▲ 閉じる' : '▼ 開く'}
            </button>
          </div>

          {isAnnouncementsOpen && (
            <div className="space-y-4">
              <form
                onSubmit={handleSaveAnnouncement}
                className="bg-nico-base border border-nico-navy/15 rounded-xl p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-nico-navy">
                    {editingAnnouncementId ? '✏️ おしらせを編集中' : '➕ 新しいおしらせを作成'}
                  </span>
                  {editingAnnouncementId && (
                    <button
                      type="button"
                      onClick={resetAnnouncementForm}
                      className="text-[11px] font-bold text-nico-navy/70 hover:text-nico-navy underline cursor-pointer"
                    >
                      編集をキャンセル
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-2.5">
                  <select
                    aria-label="おしらせ種別"
                    value={announcementCategory}
                    onChange={(e) =>
                      setAnnouncementCategory(e.target.value as AnnouncementCategory)
                    }
                    className="border border-nico-navy/25 bg-nico-base text-nico-navy px-3 py-2 rounded-lg text-xs font-bold focus:outline-none focus:ring-2 focus:ring-nico-sub"
                  >
                    <option value="update">✨ アップデート</option>
                    <option value="info">📢 おしらせ</option>
                    <option value="maintenance">🛠️ メンテナンス</option>
                  </select>

                  <input
                    type="text"
                    value={announcementTitle}
                    onChange={(e) => setAnnouncementTitle(e.target.value)}
                    placeholder="タイトル（例：検索機能を改善しました！）"
                    maxLength={120}
                    className="border border-nico-navy/25 bg-nico-base text-nico-navy px-3 py-2 rounded-lg text-sm font-bold focus:outline-none focus:ring-2 focus:ring-nico-sub"
                  />
                </div>

                <textarea
                  rows={4}
                  value={announcementBody}
                  onChange={(e) => setAnnouncementBody(e.target.value)}
                  placeholder="おしらせ本文（改行そのまま表示されます）"
                  maxLength={4000}
                  className="w-full border border-nico-navy/25 bg-nico-base text-nico-navy px-3 py-2 rounded-lg text-xs sm:text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-nico-sub"
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-nico-navy cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={announcementPinned}
                      onChange={(e) => setAnnouncementPinned(e.target.checked)}
                      className="rounded accent-[#352C4E] cursor-pointer"
                    />
                    <span>📌 一覧の上部に固定する</span>
                  </label>

                  <button
                    type="submit"
                    disabled={
                      isSavingAnnouncement ||
                      !announcementTitle.trim() ||
                      !announcementBody.trim()
                    }
                    className="nico-btn-sub bg-nico-sub hover:bg-nico-sub/90 disabled:opacity-50 text-nico-navy font-extrabold text-xs px-5 py-2 rounded-lg border border-nico-navy/20 transition-colors cursor-pointer"
                  >
                    {isSavingAnnouncement
                      ? '保存中...'
                      : editingAnnouncementId
                      ? '💾 更新を保存'
                      : '💾 おしらせを保存'}
                  </button>
                </div>
              </form>

              {announcements.length > 0 && (
                <div className="border border-nico-navy/15 rounded-xl overflow-hidden divide-y divide-nico-navy/10 bg-nico-base">
                  {announcements.map((ann) => (
                    <div
                      key={ann.id}
                      className="p-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                          <span className="px-2 py-0.5 rounded-full font-extrabold bg-nico-sub/70 text-nico-navy">
                            {ann.category === 'maintenance'
                              ? '🛠️ メンテ'
                              : ann.category === 'info'
                              ? '📢 おしらせ'
                              : '✨ アプデ'}
                          </span>
                          {ann.pinned && (
                            <span className="px-2 py-0.5 rounded-full font-extrabold bg-nico-navy text-nico-sub">
                              📌 固定
                            </span>
                          )}
                          <span className="font-mono text-nico-navy/55">
                            {formatDateTimeJp(ann.publishedAt)}
                          </span>
                          {ann.pushedAt && (
                            <span className="px-2 py-0.5 rounded-full font-bold bg-nico-teal/15 text-nico-teal">
                              🔔 配信済 ({formatDateTimeJp(ann.pushedAt)})
                            </span>
                          )}
                        </div>
                        <div className="text-xs sm:text-sm font-extrabold text-nico-navy">
                          {ann.title}
                        </div>
                        <p className="text-xs text-nico-navy/75 whitespace-pre-line line-clamp-3">
                          {ann.body}
                        </p>
                      </div>

                      <div className="flex flex-wrap sm:flex-col items-stretch gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleEditAnnouncement(ann)}
                          className="text-[11px] font-bold px-2.5 py-1.5 rounded-lg border border-nico-navy/20 bg-nico-main/50 hover:bg-nico-main text-nico-navy cursor-pointer"
                        >
                          ✏️ 編集
                        </button>
                        <button
                          type="button"
                          disabled={pushingAnnouncementId === ann.id}
                          onClick={() => handlePushAnnouncement(ann)}
                          className="text-[11px] font-extrabold px-2.5 py-1.5 rounded-lg border border-nico-navy/20 bg-nico-sub/80 hover:bg-nico-sub disabled:opacity-50 text-nico-navy cursor-pointer"
                        >
                          {pushingAnnouncementId === ann.id
                            ? '配信中...'
                            : '🔔 アプデ通知配信'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteAnnouncement(ann)}
                          className="text-[11px] font-bold px-2.5 py-1.5 rounded-lg border border-nico-coral/40 bg-nico-coral/15 hover:bg-nico-coral/25 text-nico-navy cursor-pointer"
                        >
                          🗑️ 削除
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        <section className="bg-nico-main/50 border border-nico-navy/15 rounded-xl p-5 space-y-3">
          <div className="space-y-1">
            <h2 className="text-sm font-extrabold text-nico-navy">
              YouTubeチャンネル自動同期センター
            </h2>
            <p className="text-xs text-nico-navy/75">
              1. チャンネルIDで同期して未収集配信を確認し、2. 一括取得＆GitHub反映まで実行できます。
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={channelInput}
              onChange={(e) => setChannelInput(e.target.value)}
              disabled={isSyncing || isCollecting}
              placeholder="チャンネルID (UC...) または @ハンドル"
              className="border border-nico-navy/25 bg-nico-base text-nico-navy px-3 py-2 flex-1 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-nico-sub"
            />
            <button
              type="button"
              onClick={handleSyncChannel}
              disabled={isSyncing || isCollecting || !channelInput.trim()}
              className="nico-btn-sub bg-nico-sub hover:bg-nico-sub/90 disabled:opacity-50 text-nico-navy font-extrabold text-xs px-5 py-2.5 rounded-lg transition-colors shrink-0 cursor-pointer"
            >
              {isSyncing ? '同期中...' : 'チャンネルを同期する'}
            </button>
          </div>

          <button
            type="button"
            onClick={handleAutoCollectAll}
            disabled={isCollecting || isSyncing || !channelInput.trim()}
            className="w-full py-2.5 rounded-lg font-extrabold text-xs text-nico-navy bg-nico-base hover:bg-nico-sub/40 border border-nico-navy/20 transition-colors disabled:opacity-50 cursor-pointer"
          >
            🚀 未収集の配信 ({uncollectedVideos.length}件) をすべて一括で自動収集する
          </button>

          {uncollectedVideos.length > 0 && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowUncollectedList((prev) => !prev)}
                className="w-full flex items-center justify-between bg-nico-base hover:bg-nico-main/50 border border-nico-navy/15 text-nico-navy font-bold text-xs px-3.5 py-2 rounded-lg transition-colors cursor-pointer"
              >
                <span>📋 未収集の配信一覧を確認する（{uncollectedVideos.length}件）</span>
                <span>{showUncollectedList ? '▲ 閉じる' : '▼ 開く'}</span>
              </button>

              {showUncollectedList && (
                <div className="mt-2 bg-nico-base border border-nico-navy/15 rounded-lg max-h-80 overflow-y-auto divide-y divide-nico-navy/10">
                  {uncollectedVideos.map((video, index) => (
                    <div
                      key={video.videoId}
                      className="p-2.5 flex items-center justify-between gap-3 hover:bg-nico-main/30"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <span className="text-[11px] font-mono text-nico-navy/50 w-6 text-right shrink-0">
                          {index + 1}.
                        </span>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={`https://i.ytimg.com/vi/${video.videoId}/mqdefault.jpg`}
                          alt={video.title}
                          className="w-20 aspect-video object-cover rounded shrink-0 bg-nico-navy"
                        />
                        <div className="min-w-0 flex-1">
                          <a
                            href={`https://www.youtube.com/watch?v=${video.videoId}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs font-bold text-nico-navy hover:text-nico-teal line-clamp-1 block"
                          >
                            {video.title}
                          </a>
                          <div className="flex items-center gap-3 text-[11px] text-nico-navy/60 mt-0.5 font-mono">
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
                            <span className="text-nico-navy/45">ID: {video.videoId}</span>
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

        <section className="bg-nico-base border border-nico-navy/15 rounded-xl p-4 space-y-2.5">
          <label className="block text-xs font-extrabold text-nico-navy">
            個別収集したい配信のURL（1行に1つ）
          </label>
          <textarea
            rows={3}
            value={bulkUrls}
            onChange={(e) => setBulkUrls(e.target.value)}
            disabled={isCollecting}
            placeholder="https://www.youtube.com/watch?v=xxxxx"
            className="w-full border border-nico-navy/25 bg-nico-base text-nico-navy rounded-lg p-3 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-nico-sub"
          />
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleCollectBulkUrls}
              disabled={isCollecting || !bulkUrls.trim()}
              className="nico-btn-sub bg-nico-sub hover:bg-nico-sub/90 disabled:opacity-50 text-nico-navy font-extrabold text-xs px-5 py-2 rounded-lg transition-colors cursor-pointer"
            >
              選択したURLのデータを収集する
            </button>
            <span className="text-xs font-bold text-nico-navy/75">
              ステータス: {statusText}
            </span>
          </div>
        </section>

        <section className="bg-nico-main/50 border border-nico-navy/15 rounded-xl p-4 space-y-3">
          <div className="space-y-0.5">
            <h2 className="text-sm font-extrabold text-nico-navy flex items-center gap-1.5">
              <span>➕</span>
              <span>項目・自動判定キーワードの管理</span>
            </h2>
            <p className="text-[11px] text-nico-navy/70">
              0件でも公開版に表示されます。変更後は右上の「🐙 GitHub更新」を押すとリモートと自動同期して本番へ反映されます。
            </p>
          </div>

          <form onSubmit={handleAddCategory} className="space-y-1.5">
            <div className="flex flex-col sm:flex-row gap-1.5">
              <input
                type="text"
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder="項目名（例: 🔴 ポケモン赤緑）"
                className="border border-nico-navy/25 bg-nico-base text-nico-navy px-2.5 py-1.5 flex-1 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-nico-sub"
              />
              <select
                value={newCategorySeries}
                onChange={(e) => setNewCategorySeries(e.target.value as SeriesOption)}
                className="border border-nico-navy/25 bg-nico-base px-2.5 py-1.5 rounded-lg text-xs font-bold text-nico-navy focus:outline-none focus:ring-2 focus:ring-nico-sub shrink-0"
              >
                {SERIES_OPTIONS.map((series) => (
                  <option key={series} value={series}>
                    {series}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="nico-btn-sub bg-nico-sub hover:bg-nico-sub/90 text-nico-navy font-extrabold text-xs px-4 py-1.5 rounded-lg transition-colors shrink-0 cursor-pointer"
              >
                項目を追加
              </button>
            </div>

            <input
              type="text"
              value={newCategoryKeywords}
              onChange={(e) => setNewCategoryKeywords(e.target.value)}
              placeholder="自動判定キーワード（カンマ区切り・任意 例: 赤緑, ポケモン赤, ポケットモンスター 緑）"
              className="w-full border border-nico-navy/25 bg-nico-base text-nico-navy px-2.5 py-1.5 rounded-lg text-[11px] focus:outline-none focus:ring-2 focus:ring-nico-sub"
            />
          </form>

          <div className="space-y-1.5 pt-0.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-bold text-nico-navy/75">
                登録済み項目一覧（{categories.length}件・枠内スクロール可）
              </div>
              <button
                type="button"
                onClick={() => setIsCategoryListOpen((prev) => !prev)}
                className="bg-nico-base hover:bg-nico-main/50 text-nico-navy font-bold text-[11px] px-2.5 py-1 rounded-lg border border-nico-navy/20 transition-colors shrink-0 cursor-pointer"
              >
                {isCategoryListOpen ? '▲ 一覧を閉じる' : '▼ 一覧を開く'}
              </button>
            </div>

            {isCategoryListOpen && (
              <div className="bg-nico-base border border-nico-navy/15 rounded-lg max-h-72 overflow-y-auto divide-y divide-nico-navy/10">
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
                            className="border border-nico-teal rounded px-2 py-0.5 text-xs font-bold bg-nico-base text-nico-navy flex-1 min-w-0 focus:outline-none focus:ring-2 focus:ring-nico-sub"
                          />
                          <button
                            type="button"
                            onClick={() => handleConfirmRenameCategory(cat)}
                            className="bg-nico-sub text-nico-navy text-[10px] font-extrabold px-2 py-0.5 rounded shrink-0 cursor-pointer"
                          >
                            確定
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingCategory(null)}
                            className="bg-nico-main/60 text-nico-navy/75 text-[10px] font-bold px-2 py-0.5 rounded shrink-0 cursor-pointer"
                          >
                            取消
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                          <div className="min-w-0 flex-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            <span className="text-xs font-bold text-nico-navy truncate">{cat}</span>
                            <span className="text-[10px] text-nico-navy/55 truncate">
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
                              className="border border-nico-navy/20 bg-nico-main/40 hover:bg-nico-base px-1.5 py-0.5 rounded text-[10px] font-bold text-nico-navy focus:outline-none focus:ring-1 focus:ring-nico-sub cursor-pointer"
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
                                  ? 'bg-nico-sub text-nico-navy border-nico-navy/25'
                                  : 'bg-nico-teal/10 hover:bg-nico-teal/20 text-nico-navy border-nico-teal/30'
                              }`}
                            >
                              🔑 キーワード ({currentKeywords.length})
                            </button>
                            <button
                              type="button"
                              onClick={() => startRenameCategory(cat)}
                              className="bg-nico-main/60 hover:bg-nico-sub/40 text-nico-navy border border-nico-navy/15 text-[10px] font-bold px-2 py-0.5 rounded transition-colors cursor-pointer"
                            >
                              ✏️ 名前変更
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteCategory(cat)}
                              className="bg-nico-coral/15 hover:bg-nico-coral/25 text-nico-navy border border-nico-coral/35 text-[10px] font-bold px-2 py-0.5 rounded transition-colors cursor-pointer"
                            >
                              🗑️ 削除
                            </button>
                          </div>
                        </div>
                      )}

                      {isKwPanelOpen && (
                        <div className="bg-nico-main/45 border border-nico-navy/15 rounded-md p-2 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1">
                            {currentKeywords.length === 0 ? (
                              <span className="text-[10px] text-nico-navy/50">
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
                                    className="inline-flex items-center gap-1 bg-nico-base border border-nico-teal rounded px-1.5 py-0.5"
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
                                      className="text-[10px] font-bold bg-nico-base text-nico-navy w-24 focus:outline-none"
                                    />
                                    <button
                                      type="button"
                                      onClick={handleConfirmRenameKeyword}
                                      className="text-[10px] font-bold text-nico-teal hover:underline cursor-pointer"
                                    >
                                      確定
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setRenamingKeyword(null)}
                                      className="text-[10px] text-nico-navy/55 hover:underline cursor-pointer"
                                    >
                                      取消
                                    </button>
                                  </span>
                                ) : (
                                  <span
                                    key={`${cat}_kw_${idx}`}
                                    className="inline-flex items-center gap-1 bg-nico-base border border-nico-navy/20 text-nico-navy text-[10px] font-bold px-2 py-0.5 rounded-full"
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
                                      className="text-nico-navy/70 hover:text-nico-navy cursor-pointer"
                                    >
                                      ✏️
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteKeywordFromCategory(cat, idx)}
                                      title="キーワードを削除"
                                      className="text-nico-coral hover:opacity-80 font-bold cursor-pointer"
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
                              className="border border-nico-navy/25 bg-nico-base text-nico-navy rounded px-2 py-0.5 text-[11px] flex-1 focus:outline-none focus:ring-1 focus:ring-nico-sub"
                            />
                            <button
                              type="button"
                              onClick={() => handleAddKeywordToCategory(cat)}
                              className="bg-nico-sub hover:bg-nico-sub/90 text-nico-navy text-[10px] font-extrabold px-2.5 py-1 rounded shrink-0 cursor-pointer"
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

        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-nico-navy">
                ローカル保存済みデータ一覧（{visibleArchives.length} / {archives.length}件）
              </h2>
              <p className="text-xs text-nico-navy/65">
                現在の自動判定カテゴリを確認でき、必要時のみプルダウンで手動固定できます。
              </p>
            </div>
            <div className="flex items-center gap-2">
              {isSavedListOpen && (
                <input
                  type="text"
                  value={savedListQuery}
                  onChange={(e) => setSavedListQuery(e.target.value)}
                  placeholder="タイトル・カテゴリで絞り込み..."
                  className="border border-nico-navy/25 bg-nico-base text-nico-navy px-2.5 py-1.5 rounded-lg text-xs w-48 sm:w-56 focus:outline-none focus:ring-2 focus:ring-nico-sub"
                />
              )}
              <button
                type="button"
                onClick={() => setIsSavedListOpen((prev) => !prev)}
                className="bg-nico-main/60 hover:bg-nico-main text-nico-navy font-bold text-xs px-3 py-1.5 rounded-lg border border-nico-navy/20 transition-colors shrink-0 cursor-pointer"
              >
                {isSavedListOpen ? '▲ 閉じる' : '▼ 開く'}
              </button>
            </div>
          </div>

          {isSavedListOpen && (
            <>
              {loading ? (
                <div className="text-center py-8 text-nico-navy/55 text-sm">読み込み中...</div>
              ) : (
                <div className="border border-nico-navy/15 rounded-xl overflow-hidden divide-y divide-nico-navy/10 bg-nico-base">
                  {visibleArchives.map((item) => {
                    const manualCat = manualAssignments[item.videoId] || '';
                    const resolvedCats = classifyVideoCategories(item.videoId, item.title);

                    return (
                      <div
                        key={item.videoId}
                        className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-nico-base hover:bg-nico-main/30 transition-colors"
                      >
                        <div className="flex items-center gap-3 flex-1 min-w-0">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={`https://i.ytimg.com/vi/${item.videoId}/mqdefault.jpg`}
                            alt={item.title}
                            loading="lazy"
                            className="w-24 aspect-video object-cover rounded shrink-0 bg-nico-navy"
                          />
                          <div className="space-y-1 min-w-0">
                            <h3 className="text-xs font-bold text-nico-navy line-clamp-2">
                              {item.title}
                            </h3>
                            <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                              {resolvedCats.map((c) => (
                                <span
                                  key={`${item.videoId}_${c}`}
                                  className="px-1.5 py-0.5 rounded-full bg-nico-main/70 border border-nico-navy/15 text-nico-navy font-bold"
                                >
                                  {c}
                                </span>
                              ))}
                              <span className="text-nico-navy/50 font-mono">
                                ID: {item.videoId}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-xs text-nico-navy/65 font-bold">手動:</span>
                          <select
                            aria-label={`${item.title} の手動カテゴリ設定`}
                            value={manualCat}
                            onChange={(e) => handleCategoryChange(item.videoId, e.target.value)}
                            className="border border-nico-navy/25 bg-nico-base px-2.5 py-1.5 rounded-lg text-xs font-bold text-nico-navy focus:outline-none focus:ring-2 focus:ring-nico-sub"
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
                    );
                  })}
                </div>
              )}
            </>
          )}
        </section>

        <section className="bg-nico-main/50 border border-nico-navy/15 rounded-xl p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold text-nico-navy flex items-center gap-1.5">
                <span>⏰</span>
                <span>
                  {isFiveAmFiltered ? '5時巡回の実行履歴' : '自動巡回ワークフローの直近履歴'}
                </span>
              </h2>
              <p className="text-[11px] text-nico-navy/70">
                開始時刻（JST）・完遂状況・不足情報やエラーの有無（枠内スクロール可）
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={fetchFiveAmRuns}
                disabled={loadingFiveAm}
                className="text-[11px] font-bold bg-nico-base hover:bg-nico-sub/40 text-nico-navy border border-nico-navy/20 px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
              >
                {loadingFiveAm ? '更新中...' : '🔄 更新'}
              </button>
              <a
                href={fiveAmActionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] font-bold text-nico-teal underline px-1.5 py-1"
              >
                GitHubログ ↗
              </a>
            </div>
          </div>

          {fiveAmError ? (
            <div className="bg-nico-base border border-nico-coral/40 text-nico-navy rounded-lg p-2.5 text-xs space-y-0.5">
              <p className="font-bold">⚠️ {fiveAmError}</p>
              <p className="text-[11px] text-nico-navy/65">
                プライベートリポジトリの場合は環境変数 <code className="font-mono">GITHUB_TOKEN</code> を設定するか、右上の「GitHubログ」から直接確認してください。
              </p>
            </div>
          ) : loadingFiveAm && fiveAmRuns.length === 0 ? (
            <div className="bg-nico-base border border-nico-navy/15 rounded-lg p-3 text-xs text-nico-navy/60">
              履歴を読み込み中...
            </div>
          ) : fiveAmRuns.length === 0 ? (
            <div className="bg-nico-base border border-nico-navy/15 rounded-lg p-3 text-xs text-nico-navy/60">
              表示できる実行履歴が見つかりませんでした。
            </div>
          ) : (
            <div className="bg-nico-base border border-nico-navy/15 rounded-lg max-h-56 overflow-y-auto divide-y divide-nico-navy/10">
              {fiveAmRuns.map((run) => (
                <div
                  key={run.id}
                  className="px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-nico-navy text-[11px]">
                        開始: {formatDateTimeJp(run.startedAt)}
                      </span>
                      <span className="font-mono text-[10px] text-nico-navy/50">
                        #{run.runNumber} ({run.event})
                      </span>
                      {run.completedNormally ? (
                        <span className="bg-nico-teal/15 text-nico-teal font-bold text-[10px] px-2 py-0.5 rounded-full">
                          ✅ 完遂（不足情報なし）
                        </span>
                      ) : run.status !== 'completed' ? (
                        <span className="bg-nico-sub text-nico-navy font-bold text-[10px] px-2 py-0.5 rounded-full">
                          ⏳ 進行中・未完遂
                        </span>
                      ) : (
                        <span className="bg-nico-coral/20 text-nico-navy font-bold text-[10px] px-2 py-0.5 rounded-full">
                          ⚠️ 未完遂・要確認
                        </span>
                      )}
                    </div>

                    {run.missingInfoNotes.length > 0 && (
                      <ul className="text-[10px] text-nico-navy bg-nico-coral/10 border border-nico-coral/30 rounded px-2 py-1 space-y-0.5">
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
                    className="text-[11px] font-bold text-nico-teal hover:underline shrink-0 self-end sm:self-center"
                  >
                    詳細ログ ↗
                  </a>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 📐 計算ロジック・データ整合性チェック（ローカル管理専用） */}
        <section className="nico-panel bg-nico-base border border-nico-navy/15 rounded-xl p-4 sm:p-5 space-y-3 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-heading font-normal text-sm sm:text-base text-nico-navy flex items-center gap-1.5">
              <span>📐 計算ロジック・データ整合性チェック（ローカル管理用）</span>
            </h2>
            <span className="font-mono text-[11px] text-nico-navy/60">
              公開版には簡潔な見方のみ表示
            </span>
          </div>

          {(() => {
            const totalCount = archives.length;
            const chatCoveredCount = archives.filter(
              (a) => (a.maxChatPerMin ?? 0) > 0
            ).length;
            const tsCoveredCount = archives.filter(
              (a) => (a.timestampCount ?? 0) > 0
            ).length;
            const chatRate =
              totalCount > 0 ? Math.round((chatCoveredCount / totalCount) * 1000) / 10 : 0;
            const top3Peak = [...archives]
              .filter((a) => (a.maxChatPerMin ?? 0) > 0)
              .sort((a, b) => (b.maxChatPerMin ?? 0) - (a.maxChatPerMin ?? 0))
              .slice(0, 3);

            return (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  <div className="bg-nico-main/50 border border-nico-navy/12 rounded-lg p-3">
                    <div className="text-[11px] text-nico-navy/60">収集済みアーカイブ</div>
                    <div className="font-mono tabular-nums text-lg font-extrabold text-nico-navy mt-0.5">
                      {totalCount}件
                    </div>
                  </div>
                  <div className="bg-nico-main/50 border border-nico-navy/12 rounded-lg p-3">
                    <div className="text-[11px] text-nico-navy/60">
                      ライブチャット（青線）実測率
                    </div>
                    <div className="font-mono tabular-nums text-lg font-extrabold text-nico-teal mt-0.5">
                      {chatCoveredCount} / {totalCount} ({chatRate}%)
                    </div>
                  </div>
                  <div className="bg-nico-main/50 border border-nico-navy/12 rounded-lg p-3">
                    <div className="text-[11px] text-nico-navy/60">
                      タイムスタンプ（赤棒）収録
                    </div>
                    <div className="font-mono tabular-nums text-lg font-extrabold text-nico-navy mt-0.5">
                      {tsCoveredCount} / {totalCount}件
                    </div>
                  </div>
                </div>

                {top3Peak.length > 0 && (
                  <div className="bg-nico-main/35 border border-nico-navy/12 rounded-lg p-3 space-y-1.5 text-xs">
                    <div className="font-bold text-nico-navy">
                      瞬間風速 TOP 3（異常スパイク目視チェック）
                    </div>
                    <ul className="space-y-1 text-[11px] text-nico-navy/80">
                      {top3Peak.map((ep, idx) => (
                        <li key={ep.videoId} className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-nico-teal">
                            #{idx + 1} {ep.maxChatPerMin}件/分
                          </span>
                          <span className="font-mono text-nico-navy/60">
                            (平均 {ep.avgChatPerMin ?? 0}件/分)
                          </span>
                          <span className="truncate">{ep.title}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="bg-nico-base border border-nico-navy/12 rounded-lg p-3 space-y-1.5 text-[11px] text-nico-navy/80 leading-relaxed">
                  <div className="font-bold text-xs text-nico-navy">集計・描画ロジック仕様</div>
                  <p>
                    ・<strong>赤棒（タイムスタンプ）</strong>：YouTube 公開コメント＆概要欄のタイムスタンプを 5 秒バケット単位で統合し、<strong>ユニーク投稿者数</strong>をカウント（同一人物の連続記載は 1 人として集計）。
                  </p>
                  <p>
                    ・<strong>青線（ライブチャット量）</strong>：ローカル／同期時の <code className="font-mono">yt-dlp live_chat</code> を 1 分バケット単位で実測集計（既知ボット荒らし文字列 <code className="font-mono">#acvr / #ozeu</code> は除外）。グラフ Y 軸・描画高さともに <code className="font-mono">件/分</code> で完全線形一致。
                  </p>
                  <p>
                    ・<strong>注目炎マーク</strong>：挨拶・開始・終了・スパチャ読みを除外し、複数人重複またはチャット量が「平均の1.35倍 かつ 最高値の75%以上」の候補から 30 分以上離して最大 2 箇所を選出。
                  </p>
                  <p>
                    ・<strong>全配信／シリーズランキング</strong>：タイムスタンプ投稿数の偏りを排除し、純粋なライブチャット実測値（最大瞬間風速・平均熱量）のみで順位付け。
                  </p>
                </div>
              </div>
            );
          })()}
        </section>
      </div>
    </main>
  );
}
