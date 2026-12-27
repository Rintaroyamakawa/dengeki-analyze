import { NextResponse } from 'next/server';
import {
  getIchinikoData,
  getJstDateKey,
  getSecondsUntilJstMidnight,
} from '@/lib/archives.server';

export async function GET() {
  try {
    const payload = await getIchinikoData();
    const untilMidnight = getSecondsUntilJstMidnight();
    const sMaxAge = Math.max(60, Math.min(3600, untilMidnight));

    return NextResponse.json(payload, {
      headers: {
        // JST 0:00 を跨がない範囲で CDN キャッシュし、日中は安定・日付切替時は即更新する
        'Cache-Control': `public, s-maxage=${sMaxAge}, stale-while-revalidate=60`,
      },
    });
  } catch (err) {
    console.error('/api/ichiniko error:', err);
    return NextResponse.json(
      { date: getJstDateKey(), item: null },
      { status: 200 }
    );
  }
}
