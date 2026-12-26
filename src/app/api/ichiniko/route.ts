import { NextResponse } from 'next/server';
import { getIchinikoData, getJstDateKey } from '@/lib/archives.server';

export async function GET() {
  try {
    const payload = await getIchinikoData();
    return NextResponse.json(payload, {
      headers: {
        // JST1日単位で固定のため、CDN/ブラウザでキャッシュして毎回全ファイル読込を回避
        'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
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
