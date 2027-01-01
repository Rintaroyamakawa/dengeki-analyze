import fs from 'node:fs';
import path from 'node:path';

const dataDir = path.join(process.cwd(), 'public', 'data');
const baseUrl = process.env.APP_URL || 'http://localhost:3000';
const delayMs = 2000; // アクセス集中を避けるための待機時間（ms）

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

if (!fs.existsSync(dataDir)) {
  console.error('public/data が見つかりません:', dataDir);
  process.exit(1);
}

const RESERVED_FILES = new Set(['index.json', 'search-index.json', '_sync-state.json']);

const allFiles = fs
  .readdirSync(dataDir)
  .filter((f) => f.endsWith('.json') && !RESERVED_FILES.has(f))
  .sort();

const unanalyzedFiles = allFiles.filter((file) => {
  try {
    const fullPath = path.join(dataDir, file);
    const json = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
    const heatmap = Array.isArray(json.heatmapData) ? json.heatmapData : [];
    return heatmap.length === 0 || heatmap.every((b) => (b?.count || 0) === 0);
  } catch {
    return true;
  }
});

// コマンド引数で件数制限したい場合: node scripts/reanalyze-heatmap.mjs --limit=56
const limitArg = process.argv.find((a) => a.startsWith('--limit='));
const limit = limitArg ? Number(limitArg.split('=')[1]) : unanalyzedFiles.length;
const targets = unanalyzedFiles.slice(
  0,
  Number.isFinite(limit) && limit > 0 ? limit : unanalyzedFiles.length
);

console.log(`全JSON: ${allFiles.length} / 未取得: ${unanalyzedFiles.length} / 今回対象: ${targets.length}`);

let success = 0;
let failed = 0;

for (let i = 0; i < targets.length; i++) {
  const file = targets[i];
  const videoId = file.replace(/\.json$/i, '');
  const url = `https://www.youtube.com/watch?v=${videoId}`;

  try {
    const res = await fetch(`${baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, force: true }),
    });

    const data = await res.json();
    if (!res.ok || data.error) {
      failed++;
      console.warn(`[${i + 1}/${targets.length}] 失敗 ${videoId}: ${data.error || res.status}`);
    } else {
      success++;
      const peak = Math.max(0, ...(data.heatmapData || []).map((d) => d.count || 0));
      console.log(
        `[${i + 1}/${targets.length}] 完了 ${videoId} (maxCount: ${data.maxCount ?? 1}, peak/min: ${peak})`
      );
    }
  } catch (err) {
    failed++;
    console.warn(`[${i + 1}/${targets.length}] 通信エラー ${videoId}:`, err.message);
  }

  if (i < targets.length - 1) {
    await sleep(delayMs);
  }
}

console.log('--- 再取得完了 ---');
console.log(`成功: ${success} / 失敗: ${failed} / 対象: ${targets.length}`);