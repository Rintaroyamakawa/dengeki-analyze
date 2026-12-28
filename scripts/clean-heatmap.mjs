import fs from 'node:fs';
import path from 'node:path';

const dataDir = path.join(process.cwd(), 'public', 'data');
const args = process.argv.slice(2);
const shouldWrite = args.includes('--write');

if (!fs.existsSync(dataDir)) {
  console.error('public/data が見つかりません:', dataDir);
  process.exit(1);
}

const RESERVED_FILES = new Set(['index.json', 'search-index.json', '_sync-state.json']);

const files = fs
  .readdirSync(dataDir)
  .filter((f) => f.endsWith('.json') && !RESERVED_FILES.has(f))
  .sort();

let suspectCount = 0;
let updatedCount = 0;

for (const file of files) {
  const filePath = path.join(dataDir, file);
  let json;
  try {
    json = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch (err) {
    console.warn(`[読込失敗] ${file}:`, err.message);
    continue;
  }

  if (!Array.isArray(json.heatmapData) || json.heatmapData.length === 0) {
    continue;
  }

  const timestamps = Array.isArray(json.timestamps) ? json.timestamps : [];
  const tsMinuteCounts = new Map();
  for (const ts of timestamps) {
    if (typeof ts?.seconds === 'number' && Number.isFinite(ts.seconds)) {
      const m = Math.floor(Math.max(0, ts.seconds) / 60);
      const c = typeof ts.count === 'number' && ts.count > 0 ? ts.count : 1;
      tsMinuteCounts.set(m, (tsMinuteCounts.get(m) || 0) + c);
    }
  }

  // 「タイムスタンプがある分だけ count が 10×ts.count になっており、それ以外の分はすべて 0」のパターンを検出
  const nonZeroPoints = json.heatmapData.filter((pt) => (pt?.count || 0) > 0);
  const looksLikeTimestampFallback =
    nonZeroPoints.length > 0 &&
    nonZeroPoints.every((pt) => {
      const expectedDummy = (tsMinuteCounts.get(pt.minute) || 0) * 10;
      return expectedDummy > 0 && pt.count === expectedDummy;
    });

  if (looksLikeTimestampFallback) {
    suspectCount++;
    console.log(`[該当] ${file} (非ゼロ ${nonZeroPoints.length} 箇所 / タイトル: ${json.title || '不明'})`);

    if (shouldWrite) {
      let nextMax = 1;
      json.heatmapData = json.heatmapData.map((pt) => {
        const expectedDummy = (tsMinuteCounts.get(pt.minute) || 0) * 10;
        const nextCount =
          expectedDummy > 0 && pt.count === expectedDummy ? 0 : Math.max(0, pt.count || 0);
        if (nextCount > nextMax) nextMax = nextCount;
        return {
          ...pt,
          count: nextCount,
        };
      });
      json.maxCount = nextMax;
      fs.writeFileSync(filePath, JSON.stringify(json, null, 2), 'utf-8');
      updatedCount++;
    }
  }
}

console.log('--- 集計結果 ---');
console.log(`全JSON数: ${files.length}`);
console.log(`タイムスタンプ代替値と判定された数: ${suspectCount}`);
if (shouldWrite) {
  console.log(`更新したファイル数: ${updatedCount}`);
} else {
  console.log('※ 確認のみ（dry-run）です。実際に0へ戻すには --write を付けて実行してください。');
}