import { NextRequest, NextResponse } from 'next/server';
import {
  getIchinikoData,
  getIchinikoHistory,
  getJstDateKey,
  getSecondsUntilJstMidnight,
} from '@/lib/archives.server';

export async function GET(req: NextRequest) {
  try {
    const historyParam = req.nextUrl.searchParams.get('history');
    const historyDays =
      historyParam !== null ? Number.parseInt(historyParam, 10) : NaN;
    const includeHistory = Number.isFinite(historyDays) && historyDays > 1;

    const payload = includeHistory
      ? await getIchinikoHistory(historyDays)
      : await getIchinikoData();

    const untilMidnight = getSecondsUntilJstMidnight();
    const sMaxAge = Math.max(60, Math.min(3600, untilMidnight));

    return NextResponse.json(payload, {
      headers: {
        // JST 0:00 を跨がない範囲で CDN キャッシュし、日中は安定・日付切替時は即更新する
        'Cache-Control': `public, s-maxage=${sMaxAge}, stale-while-revalidate=60`,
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
      { date: getJstDateKey(), item: null, history: [] },
      { status: 200 }
    );
  }
}
