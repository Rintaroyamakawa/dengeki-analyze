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
  timestamps?: RawTimestamp[];
};

type RawArchiveSummary = {
  videoId?: string;
  title?: string;
  timestampCount?: number;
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
  const dataDir = path.join(process.cwd(), 'data');

  try {
    const indexList =
      (await readJsonSafe<RawArchiveSummary[]>(path.join(dataDir, 'archives.json'))) ?? [];

    const candidates: Array<{
      videoId: string;
      videoTitle: string;
      time: string;
      seconds: number;
      label: string;
      source: string;
      authors: string[];
      count: number;
    }> = [];

    const targetArchives = indexList
      .filter((a) => typeof a.videoId === 'string' && a.videoId.trim().length > 0)
      .slice(0, 80);

    for (const arch of targetArchives) {
      const videoId = arch.videoId!.trim();
      const detail = await readJsonSafe<RawArchiveDetail>(
        path.join(dataDir, `${videoId}.json`)
      );
      if (!detail?.timestamps || !Array.isArray(detail.timestamps)) continue;

      const videoTitle = detail.title || arch.title || 'アーカイブ配信';
      for (const ts of detail.timestamps) {
        if (!ts?.label || typeof ts.label !== 'string') continue;
        const seconds =
          typeof ts.seconds === 'number' && Number.isFinite(ts.seconds)
            ? Math.max(0, Math.floor(ts.seconds))
            : 0;
        candidates.push({
          videoId,
          videoTitle,
          time: ts.time || formatSecondsToTimestamp(seconds),
          seconds,
          label: ts.label,
          source: ts.source || 'タイムスタンプ',
          authors: Array.isArray(ts.authors) ? ts.authors : [],
          count: typeof ts.count === 'number' && ts.count > 0 ? ts.count : 1,
        });
      }
    }

    if (candidates.length === 0) {
      return NextResponse.json({ date: dateKey, item: null });
    }

    const picked = candidates[hashDateString(dateKey) % candidates.length];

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