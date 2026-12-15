import { NextResponse } from 'next/server';
import fs from 'node:fs/promises';
import path from 'node:path';

type RawTimestamp = {
  time?: string;
  seconds?: number;
  label?: string;
  source?: string;
  authors?: string[];
  count?: number;
};

type RawHeatmapPoint = {
  minute?: number;
  count?: number;
};

type RawArchiveDetail = {
  videoId?: string;
  title?: string;
  publishedAt?: string | null;
  timestamps?: RawTimestamp[];
  heatmapData?: RawHeatmapPoint[];
};

type IchinikoCandidate = {
  videoId: string;
  videoTitle: string;
  time: string;
  seconds: number;
  label: string;
  source: string;
  authors: string[];
  count: number;
  chatPeakCount: number;
  chatNearSum: number;
};

type EligibleArchive = {
  videoId: string;
  videoTitle: string;
  totalChatCount: number;
  candidates: IchinikoCandidate[];
};

// 「今日のいちニコ」として選ばれるアーカイブの最低条件
const MIN_ARCHIVE_CANDIDATES = 3;
const MIN_ARCHIVE_CHAT_COUNT = 20;
// タイムスタンプ周辺（±90秒）のチャット盛り上がり集計幅
const CHAT_WINDOW_SECONDS = 90;

const EXCLUDED_PATTERNS: RegExp[] = [
  /ゲーム開始/,
  /配信開始/,
  /枠開始/,
  /本編開始/,
  /スタート/,
  /^op$/i,
  /オープニング/,
  /待機(?:枠|所|中)?/,
  /おはニコ/,
  /こんニコ/,
  /いらっしゃい/,
  /おつニコ/,
  /お疲れ(?:様|さまでした|さまです)?/,
  /おつかれ(?:さま|さまでした)?/,
  /配信終了/,
  /枠終了/,
  /本編終了/,
  /(?:^|[\s【（(])終了(?:$|[\s】）)])/,
  /^ed$/i,
  /エンディング/,
  /おやすみ/,
  /バイバイ/,
  /またね/,
];

const isExcludedBoundaryLabel = (label: string): boolean => {
  const normalized = label.normalize('NFKC').trim();
  if (!normalized) return true;
  return EXCLUDED_PATTERNS.some((pattern) => pattern.test(normalized));
};

const getJstDateKey = (now = new Date()): string => {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(now);
};

const hashDateString = (dateStr: string): number => {
  let hash = 2166136261;
  for (let i = 0; i < dateStr.length; i++) {
    hash ^= dateStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
};

const formatSecondsToTimestamp = (totalSeconds: number): string => {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }
  return `${m}:${s.toString().padStart(2, '0')}`;
};

async function readJsonSafe<T>(filePath: string): Promise<T | null> {
  try {
    const raw = await fs.readFile(filePath, 'utf-8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function measureChatAroundSeconds(
  heatmapPoints: Array<{ minute: number; count: number }>,
  targetSeconds: number
): { chatPeakCount: number; chatNearSum: number } {
  if (heatmapPoints.length === 0) {
    return { chatPeakCount: 0, chatNearSum: 0 };
  }

  const startMin = Math.floor(Math.max(0, targetSeconds - CHAT_WINDOW_SECONDS) / 60);
  const endMin = Math.floor((targetSeconds + CHAT_WINDOW_SECONDS) / 60);

  let chatPeakCount = 0;
  let chatNearSum = 0;

  for (const pt of heatmapPoints) {
    if (pt.minute >= startMin && pt.minute <= endMin) {
      chatNearSum += pt.count;
      if (pt.count > chatPeakCount) {
        chatPeakCount = pt.count;
      }
    }
  }

  return { chatPeakCount, chatNearSum };
}

function pickBestCandidateInArchive(archive: EligibleArchive): IchinikoCandidate | null {
  if (archive.candidates.length === 0) return null;

  const sorted = [...archive.candidates].sort((a, b) => {
    // 1. 周辺区間の最大チャット盛り上がり（1分あたりのコメント数）
    if (b.chatPeakCount !== a.chatPeakCount) {
      return b.chatPeakCount - a.chatPeakCount;
    }
    // 2. 周辺区間の累計チャット数
    if (b.chatNearSum !== a.chatNearSum) {
      return b.chatNearSum - a.chatNearSum;
    }
    // 3. タイムスタンプの重複設定数（🔥 何人設定）
    if (b.count !== a.count) {
      return b.count - a.count;
    }
    // 4. 同じなら早い秒数優先
    return a.seconds - b.seconds;
  });

  return sorted[0];
}

export async function GET() {
  const dateKey = getJstDateKey();
  const dataDir = path.join(process.cwd(), 'public', 'data');

  try {
    let fileNames: string[] = [];
    try {
      const entries = await fs.readdir(dataDir);
      fileNames = entries.filter((f) => f.endsWith('.json')).sort();
    } catch {
      return NextResponse.json({ date: dateKey, item: null });
    }

    const qualifiedArchives: EligibleArchive[] = [];
    const fallbackArchives: EligibleArchive[] = [];

    for (const file of fileNames) {
      const videoIdFromFile = file.replace(/\.json$/i, '');
      const detail = await readJsonSafe<RawArchiveDetail>(path.join(dataDir, file));
      if (!detail?.timestamps || !Array.isArray(detail.timestamps)) continue;

      const videoId = (detail.videoId || videoIdFromFile).trim();
      if (!videoId) continue;
      const videoTitle = detail.title || `配信アーカイブ #${videoId}`;

      const normalizedHeatmap: Array<{ minute: number; count: number }> = Array.isArray(
        detail.heatmapData
      )
        ? detail.heatmapData
            .filter(
              (h): h is { minute: number; count: number } =>
                typeof h?.minute === 'number' &&
                Number.isFinite(h.minute) &&
                typeof h?.count === 'number' &&
                Number.isFinite(h.count)
            )
            .map((h) => ({
              minute: Math.max(0, Math.floor(h.minute)),
              count: Math.max(0, h.count),
            }))
        : [];

      const totalChatCount = normalizedHeatmap.reduce((acc, h) => acc + h.count, 0);

      const filteredCandidates: IchinikoCandidate[] = [];
      const allCandidates: IchinikoCandidate[] = [];

      for (const ts of detail.timestamps) {
        if (!ts?.label || typeof ts.label !== 'string') continue;
        const seconds =
          typeof ts.seconds === 'number' && Number.isFinite(ts.seconds)
            ? Math.max(0, Math.floor(ts.seconds))
            : 0;
        const { chatPeakCount, chatNearSum } = measureChatAroundSeconds(
          normalizedHeatmap,
          seconds
        );

        const candidate: IchinikoCandidate = {
          videoId,
          videoTitle,
          time: ts.time || formatSecondsToTimestamp(seconds),
          seconds,
          label: ts.label,
          source: ts.source || 'タイムスタンプ',
          authors: Array.isArray(ts.authors) ? ts.authors : [],
          count: typeof ts.count === 'number' && ts.count > 0 ? ts.count : 1,
          chatPeakCount,
          chatNearSum,
        };

        allCandidates.push(candidate);
        if (!isExcludedBoundaryLabel(ts.label)) {
          filteredCandidates.push(candidate);
        }
      }

      const activeCandidates =
        filteredCandidates.length > 0 ? filteredCandidates : allCandidates;
      if (activeCandidates.length === 0) continue;

      const entry: EligibleArchive = {
        videoId,
        videoTitle,
        totalChatCount,
        candidates: activeCandidates,
      };

      fallbackArchives.push(entry);

      const hasEnoughChat =
        totalChatCount >= MIN_ARCHIVE_CHAT_COUNT ||
        activeCandidates.some((c) => c.chatPeakCount > 0);

      if (activeCandidates.length >= MIN_ARCHIVE_CANDIDATES && hasEnoughChat) {
        qualifiedArchives.push(entry);
      }
    }

    const archivePool =
      qualifiedArchives.length > 0 ? qualifiedArchives : fallbackArchives;
    if (archivePool.length === 0) {
      return NextResponse.json({ date: dateKey, item: null });
    }

    const selectedArchive =
      archivePool[hashDateString(dateKey) % archivePool.length];
    const picked = pickBestCandidateInArchive(selectedArchive);

    if (!picked) {
      return NextResponse.json({ date: dateKey, item: null });
    }

    return NextResponse.json({
      date: dateKey,
      item: {
        id: `${dateKey}_${picked.videoId}_${picked.seconds}`,
        videoId: picked.videoId,
        videoTitle: picked.videoTitle,
        time: picked.time,
        seconds: picked.seconds,
        label: picked.label,
        source: picked.source,
        authors: picked.authors,
        count: picked.count,
      },
    });
  } catch (err) {
    console.error('/api/ichiniko error:', err);
    return NextResponse.json({ date: dateKey, item: null }, { status: 200 });
  }
}