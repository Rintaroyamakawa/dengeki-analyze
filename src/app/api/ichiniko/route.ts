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