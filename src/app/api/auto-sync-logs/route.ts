import { NextRequest, NextResponse } from 'next/server';
import { loadAutoSyncLogs, loadAutoSyncState } from '@/lib/autoSyncEngine';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const limitParam = Number(searchParams.get('limit') || '100');
    const limit = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(limitParam, 300) : 100;

    const logs = loadAutoSyncLogs(limit);
    const state = loadAutoSyncState();
    const activeTracked = Object.values(state.videos).filter((v) => v.phase !== 'done');

    return NextResponse.json({
      success: true,
      logs,
      activeTrackedCount: activeTracked.length,
      lastDailySweepDateJst: state.lastDailySweepDateJst,
    });
  } catch (error) {
    console.error('Failed to load auto-sync logs:', error);
    return NextResponse.json(
      { error: '自動更新ログの読み込みに失敗しました' },
      { status: 500 }
    );
  }
}