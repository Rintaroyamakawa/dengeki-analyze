import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.join(process.cwd(), 'public', 'data');
const CONFIG_PATH = path.join(process.cwd(), 'src', 'config', 'category-config.json');
const INDEX_PATH = path.join(DATA_DIR, 'index.json');
const SEARCH_INDEX_PATH = path.join(DATA_DIR, 'search-index.json');

const RESERVED_FILES = new Set([
  'index.json',
  'search-index.json',
  'archives.json',
  '_sync-state.json',
]);

function formatSeconds(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

function normalizeCategory(cat) {
  const trimmed = String(cat || '').trim().replace(/\u3000+/g, ' ');
  if (trimmed === '🐈 スーパーマリオ 3Dワールド') return '💫 スーパーマリオ 3Dワールド';
  if (trimmed === '🎞️ 同時視聴') return '🎬 同時視聴';
  return trimmed;
}

function loadCategoryConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'));
    }
  } catch (err) {
    console.warn('category-config.json の読み込みに失敗:', err);
  }
  return { categories: [], manualAssignments: {}, categoryKeywords: {} };
}

function buildClassifier(cfg) {
  const available = new Set((cfg.categories || []).map(normalizeCategory));
  const manual = new Map([
    ['Y6zCtzveayA', '☕ 雑談'],
    ['3P5GTXoTH_Q', '☕ 雑談'],
  ]);
  for (const [id, cat] of Object.entries(cfg.manualAssignments || {})) {
    if (typeof cat === 'string' && cat.trim()) {
      manual.set(id.trim(), normalizeCategory(cat));
    }
  }

  const rules = [];
  for (const [rawCat, list] of Object.entries(cfg.categoryKeywords || {})) {
    const cat = normalizeCategory(rawCat);
    if (available.size > 0 && !available.has(cat)) continue;
    if (!Array.isArray(list)) continue;
    for (const rawKw of list) {
      const kw = String(rawKw || '').normalize('NFKC').trim();
      if (!kw) continue;
      rules.push({ cat, kw, kwLower: kw.toLowerCase() });
    }
  }
  rules.sort((a, b) => b.kw.length - a.kw.length);

  const matchText = (text) => {
    const norm = String(text || '').normalize('NFKC').trim();
    if (!norm) return null;
    const lower = norm.toLowerCase();
    for (const r of rules) {
      if (norm.includes(r.kw) || lower.includes(r.kwLower)) return r.cat;
    }
    return null;
  };

  return (videoId, rawTitle) => {
    const m = manual.get(videoId.trim());
    if (m) return m;
    const title = String(rawTitle || '').trim();
    if (!title) return '☕ 雑談';

    const brackets = title.match(/【([^】]+)】/g);
    if (brackets) {
      const inner = brackets
        .map((b) => b.slice(1, -1))
        .filter((s) => !s.includes('電撃ニコ'))
        .join(' ');
      if (inner) {
        const hit = matchText(inner);
        if (hit) return hit;
      }
    }

    return matchText(title) || '☕ 雑談';
  };
}

function main() {
  if (!fs.existsSync(DATA_DIR)) {
    console.log('public/data が存在しないためスキップしました。');
    return;
  }

  const cfg = loadCategoryConfig();
  const classify = buildClassifier(cfg);

  const files = fs
    .readdirSync(DATA_DIR)
    .filter((f) => {
      const lower = f.toLowerCase();
      return lower.endsWith('.json') && !RESERVED_FILES.has(lower);
    });

  const archives = [];
  const searchItems = [];

  for (const file of files) {
    const filePath = path.join(DATA_DIR, file);
    const videoId = file.replace(/\.json$/i, '');

    let title = videoId;
    let publishedAt = null;
    let collectedAt = null;
    let timestampCount = 0;
    const tsTuples = [];

    try {
      const json = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      if (typeof json.title === 'string' && json.title.trim()) title = json.title;
      if (typeof json.publishedAt === 'string' && json.publishedAt.trim()) {
        publishedAt = json.publishedAt;
      }
      if (typeof json.collectedAt === 'string' && json.collectedAt.trim()) {
        collectedAt = json.collectedAt;
      }
      if (Array.isArray(json.timestamps)) {
        timestampCount = json.timestamps.length;
        for (const ts of json.timestamps) {
          if (!ts || typeof ts.label !== 'string' || !ts.label.trim()) continue;
          const seconds =
            typeof ts.seconds === 'number' && Number.isFinite(ts.seconds)
              ? Math.max(0, Math.floor(ts.seconds))
              : 0;
          const time =
            typeof ts.time === 'string' && ts.time.trim()
              ? ts.time.trim()
              : formatSeconds(seconds);
          const count = typeof ts.count === 'number' && ts.count > 0 ? ts.count : 1;
          tsTuples.push([seconds, time, ts.label, count]);
        }
      }
    } catch {
      // 読み込み失敗時はフォールバック
    }

    const fallbackDate = publishedAt || collectedAt || '1970-01-01T00:00:00.000Z';
    archives.push({
      videoId,
      title,
      publishedAt,
      updatedAt: fallbackDate,
      collectedAt: collectedAt || fallbackDate,
      timestampCount,
      category: classify(videoId, title),
    });

    if (tsTuples.length > 0) {
      searchItems.push({
        v: videoId,
        t: title,
        p: publishedAt,
        ts: tsTuples,
      });
    }
  }

  archives.sort((a, b) => {
    const tA = new Date(a.publishedAt || a.collectedAt || a.updatedAt || 0).getTime();
    const tB = new Date(b.publishedAt || b.collectedAt || b.updatedAt || 0).getTime();
    return (Number.isFinite(tB) ? tB : 0) - (Number.isFinite(tA) ? tA : 0);
  });

  const orderMap = new Map(archives.map((a, idx) => [a.videoId, idx]));
  searchItems.sort(
    (a, b) =>
      (orderMap.get(a.v) ?? Number.MAX_SAFE_INTEGER) -
      (orderMap.get(b.v) ?? Number.MAX_SAFE_INTEGER)
  );

  const generatedAt = new Date().toISOString();

  function writeIfDataChanged(filePath, dataKey, nextData, count) {
    let existing = null;
    try {
      if (fs.existsSync(filePath)) {
        existing = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      }
    } catch {
      existing = null;
    }

    if (
      existing &&
      existing.count === count &&
      JSON.stringify(existing[dataKey]) === JSON.stringify(nextData)
    ) {
      return { written: false, sizeBytes: fs.statSync(filePath).size };
    }

    const serialized = JSON.stringify({
      generatedAt,
      count,
      [dataKey]: nextData,
    });
    fs.writeFileSync(filePath, serialized, 'utf-8');
    return { written: true, sizeBytes: serialized.length };
  }

  const idxRes = writeIfDataChanged(INDEX_PATH, 'archives', archives, archives.length);
  const searchRes = writeIfDataChanged(
    SEARCH_INDEX_PATH,
    'items',
    searchItems,
    searchItems.length
  );

  console.log(
    `Built indexes: index.json (${archives.length} archives, ${(idxRes.sizeBytes / 1024).toFixed(1)} KB${idxRes.written ? '' : ', unchanged'}), ` +
      `search-index.json (${searchItems.length} videos, ${(searchRes.sizeBytes / 1024).toFixed(1)} KB${searchRes.written ? '' : ', unchanged'})`
  );
}

main();
