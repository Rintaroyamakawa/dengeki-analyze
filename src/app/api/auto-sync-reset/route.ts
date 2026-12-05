import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

export async function POST() {
  try {
    const dataDir = path.join(process.cwd(), 'public', 'data');
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }

    const statePath = path.join(dataDir, '_auto_sync_state.json');
    const logsPath = path.join(dataDir, '_auto_sync_logs.json');

    const initialState = {
      channelId: '',
      lastDailySweepDateJst: null,
      videos: {},
    };

    fs.writeFileSync(statePath, JSON.stringify(initialState, null, 2), 'utf-8');
    fs.writeFileSync(logsPath, JSON.stringify([], null, 2), 'utf-8');

    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'リセットに失敗しました';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}