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

type RawArchiveDetail = {
  videoId?: string;
  title?: string;
  publishedAt?: string | null;
  timestamps?: RawTimestamp[];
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
};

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

export async function GET() {
  const dateKey = getJstDateKey();
  const dataDir = path.join(process.cwd(), 'public', 'data');

  try {
    let fileNames: string[] = [];
    try {
      const entries = await fs.readdir(dataDir);
      fileNames = entries.filter((f) => f.endsWith('.json'));
    } catch {
      return NextResponse.json({ date: dateKey, item: null });
    }

    const allCandidates: IchinikoCandidate[] = [];
    const filteredCandidates: IchinikoCandidate[] = [];

    for (const file of fileNames) {
      const videoIdFromFile = file.replace(/\.json$/i, '');
      const detail = await readJsonSafe<RawArchiveDetail>(path.join(dataDir, file));
      if (!detail?.timestamps || !Array.isArray(detail.timestamps)) continue;

      const videoId = (detail.videoId || videoIdFromFile).trim();
      if (!videoId) continue;
      const videoTitle = detail.title || `配信アーカイブ #${videoId}`;

      for (const ts of detail.timestamps) {
        if (!ts?.label || typeof ts.label !== 'string') continue;
        const seconds =
          typeof ts.seconds === 'number' && Number.isFinite(ts.seconds)
            ? Math.max(0, Math.floor(ts.seconds))
            : 0;
        const candidate: IchinikoCandidate = {
          videoId,
          videoTitle,
          time: ts.time || formatSecondsToTimestamp(seconds),
          seconds,
          label: ts.label,
          source: ts.source || 'タイムスタンプ',
          authors: Array.isArray(ts.authors) ? ts.authors : [],
          count: typeof ts.count === 'number' && ts.count > 0 ? ts.count : 1,
        };

        allCandidates.push(candidate);
        if (!isExcludedBoundaryLabel(ts.label)) {
          filteredCandidates.push(candidate);
        }
      }
    }

    const pool = filteredCandidates.length > 0 ? filteredCandidates : allCandidates;
    if (pool.length === 0) {
      return NextResponse.json({ date: dateKey, item: null });
    }

    const picked = pool[hashDateString(dateKey) % pool.length];

    return NextResponse.json({
      date: dateKey,
      item: {
        id: `${dateKey}_${picked.videoId}_${picked.seconds}`,
        ...picked,
      },
    });
  } catch (err) {
    console.error('/api/ichiniko error:', err);
    return NextResponse.json({ date: dateKey, item: null }, { status: 200 });
  }
}