import { NextRequest, NextResponse } from 'next/server';
import {
  getIchinikoData,
  getIchinikoHistory,
  getJstDateKey,
  getSecondsUntilJstMidnight,
} from '@/lib/archives.server';

export async function GET(req: NextRequest) {
  try {
    const now = new Date();
    const historyParam = req.nextUrl.searchParams.get('history');
    const historyDays =
      historyParam !== null ? Number.parseInt(historyParam, 10) : NaN;
    const includeHistory = Number.isFinite(historyDays) && historyDays > 1;

    const payload = includeHistory
      ? await getIchinikoHistory(historyDays)
      : await getIchinikoData();

    const untilMidnight = getSecondsUntilJstMidnight(now);
    const sMaxAge = Math.max(1, Math.min(3600, untilMidnight));
    const swr = Math.min(60, Math.max(0, untilMidnight - 1));

    return NextResponse.json(payload, {
      headers: {
        // JST 0:00 を絶対に跨がない範囲で CDN キャッシュし、日中は安定・日付切替時は即更新する
        'Cache-Control': `public, s-maxage=${sMaxAge}, stale-while-revalidate=${swr}`,
      },
    });
  } catch (err: unknown) {
    const digest =
      typeof err === 'object' && err !== null && 'digest' in err
        ? (err as { digest?: unknown }).digest
        : undefined;
    if (digest === 'NEXT_PRERENDER_INTERRUPTED') {
      throw err;
    }
    console.error('/api/ichiniko error:', err);
    return NextResponse.json(
      { date: getJstDateKey(), item: null, history: [], error: 'Failed to load ichiniko' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
