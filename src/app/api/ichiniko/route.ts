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
    const dateParam = req.nextUrl.searchParams.get('date')?.trim() || '';
    const validDateParam = /^\d{4}-\d{2}-\d{2}$/.test(dateParam)
      ? dateParam
      : undefined;
    const historyDays =
      historyParam !== null ? Number.parseInt(historyParam, 10) : NaN;
    const includeHistory =
      !validDateParam && Number.isFinite(historyDays) && historyDays > 1;

    const payload = includeHistory
      ? await getIchinikoHistory(historyDays)
      : await getIchinikoData(validDateParam);

    const untilMidnight = getSecondsUntilJstMidnight(now);
    const sMaxAge = validDateParam
      ? 3600
      : Math.max(1, Math.min(600, untilMidnight));
    const swr = validDateParam
      ? 300
      : Math.min(60, Math.max(0, untilMidnight - 1));

    return NextResponse.json(payload, {
      headers: {
        // JST 0:00 を絶対に跨がない範囲で CDN キャッシュし、日中は確定ロック結果を高速配信する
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
