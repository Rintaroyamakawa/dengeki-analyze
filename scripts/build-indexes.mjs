import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.join(process.cwd(), 'public', 'data');
const CONFIG_PATH = path.join(process.cwd(), 'src', 'config', 'category-config.json');
const INDEX_PATH = path.join(DATA_DIR, 'index.json');
const SEARCH_INDEX_PATH = path.join(DATA_DIR, 'search-index.json');

const MOOD_BIT_MAP = {
  godplay: 1 << 0,
  scream: 1 << 1,
  voice: 1 << 2,
  sing: 1 << 3,
  pon: 1 << 4,
  cute: 1 << 5,
};

function encodeMoodBitmask(moods) {
  let mask = 0;
  for (const m of moods) {
    const bit = MOOD_BIT_MAP[m];
    if (bit) mask |= bit;
  }
  return mask;
}

const RESERVED_FILES = new Set([
  'index.json',
  'search-index.json',
  'archives.json',
  '_sync-state.json',
]);

const EXCLUDED_HIGHLIGHT_PATTERNS = [
  /ゲーム開始/,
  /配信開始/,
  /枠開始/,
  /本編開始/,
  /^開始$/,
  /^(?:配信|枠|本編|ゲーム)?スタート[!！〜~ー]*$/,
  /^op$/i,
  /^オープニング(?:[\s・]|$)/,
  /待機(?:枠|所|中)?/,
  /^(?:開幕|はじまり|始まり)(?:[\s]|$)/,
  /おは[ニコにこ]/,
  /こん[ニコにこ]/,
  /いらっしゃい/,
  /おつ[ニコにこ]/,
  /^(?:ご)?(?:挨拶|あいさつ)$/,
  /(?:最初|はじめ|終わり|おわり|締め|しめ)の(?:ご)?(?:挨拶|あいさつ)/,
  /^(?:ただいま|おかえり|おかえりなさい)$/,
  /^(?:お疲れ|おつかれ)(?:様|さま|さまでした|さまです)?[!！〜~ー]*$/,
  /配信終了/,
  /枠終了/,
  /本編終了/,
  /枠移動/,
  /オフラインになる/,
  /(?:^|[\s【（(])終了(?:$|[\s】）)])/,
  /^(?:閉幕|おわり|終わり)(?:[\s]|$)/,
  /^ed$/i,
  /^(?:配信|枠)?エンディング(?:[\s・]|$)/,
  /^おやすみ[!！〜~ー]*$/,
  /^(?:バイバイ|ばいばい)[!！〜~ー]*$/,
  /^またね[!！〜~ー]*$/,
  /スパチャ読み/,
  /スーパーチャット読み/,
  /メンバー(?:シップ)?読み/,
  /^[（(【\[]?見どころ[）)】\]]?$/,
];

function isExcludedHighlightLabel(label) {
  const normalized = String(label || '').normalize('NFKC').trim();
  if (!normalized) return true;
  return EXCLUDED_HIGHLIGHT_PATTERNS.some((p) => p.test(normalized));
}

function summarizeHeatmapAndTopHighlight(rawHeatmap, tsTuples) {
  const heatmap = Array.isArray(rawHeatmap)
    ? rawHeatmap
        .filter(
          (h) =>
            h &&
            typeof h.minute === 'number' &&
            Number.isFinite(h.minute) &&
            typeof h.count === 'number' &&
            Number.isFinite(h.count)
        )
        .map((h) => ({
          minute: Math.max(0, Math.floor(h.minute)),
          count: Math.max(0, h.count),
        }))
    : [];

  let maxChatPerMin = 0;
  let peakChatMinute = 0;
  let chatSum = 0;
  for (const pt of heatmap) {
    if (pt.count > maxChatPerMin) {
      maxChatPerMin = pt.count;
      peakChatMinute = pt.minute;
    }
    chatSum += pt.count;
  }
  const avgChatPerMin =
    heatmap.length > 0 ? Math.round((chatSum / heatmap.length) * 10) / 10 : 0;

  if (tsTuples.length === 0) {
    if (maxChatPerMin > 0) {
      const sec = Math.max(0, peakChatMinute * 60);
      return {
        maxChatPerMin,
        avgChatPerMin,
        topHighlight: {
          seconds: sec,
          time: formatSeconds(sec),
          label: `チャット最大瞬間風速（${maxChatPerMin}件/分）`,
          count: 0,
          chatPeak: maxChatPerMin,
          chatSpike: Math.max(0, Math.round((maxChatPerMin - avgChatPerMin) * 10) / 10),
        },
      };
    }
    return { maxChatPerMin, avgChatPerMin, topHighlight: null };
  }

  const eligible = tsTuples.filter(([, , label]) => !isExcludedHighlightLabel(label));
  const basePool = eligible.length > 0 ? eligible : tsTuples;
  const standalone = basePool.filter(([, , label]) => !/^[∟└┣├┗]/.test(label.trim()));
  const pool = standalone.length > 0 ? standalone : basePool;

  const scored = pool.map(([seconds, time, label, count]) => {
    const centerMin = Math.floor(Math.max(0, seconds) / 60);
    const startMin = Math.floor(Math.max(0, seconds - 90) / 60);
    const endMin = Math.floor((seconds + 90) / 60);
    const baseStartMin = Math.max(0, centerMin - 12);
    const baseEndMin = centerMin + 12;

    let chatPeak = 0;
    let baseSum = 0;
    let baseCount = 0;
    for (const pt of heatmap) {
      if (pt.minute >= startMin && pt.minute <= endMin) {
        if (pt.count > chatPeak) chatPeak = pt.count;
      } else if (pt.minute >= baseStartMin && pt.minute <= baseEndMin) {
        baseSum += pt.count;
        baseCount += 1;
      }
    }
    const baseline = baseCount > 0 ? baseSum / baseCount : 0;
    const chatSpike = Math.max(0, Math.round((chatPeak - baseline) * 10) / 10);
    const chatSpikeRatio = chatPeak / Math.max(2, baseline);
    return { seconds, time, label, count, chatPeak, chatSpike, chatSpikeRatio };
  });

  const maxPeak = Math.max(0, ...scored.map((c) => c.chatPeak));
  const maxSpike = Math.max(0, ...scored.map((c) => c.chatSpike));

  // タイムスタンプ師の投稿数ブレに左右されないよう、チャット熱量（急上昇スパイク＋瞬間風速）のみで順位付け
  const scoreOf = (c) => {
    if (maxPeak <= 0) return 0;
    const peakNorm = c.chatPeak / maxPeak;
    const spikeNorm = maxSpike > 0 ? c.chatSpike / maxSpike : 0;
    const ratioNorm = Math.min(c.chatSpikeRatio, 5) / 5;
    return spikeNorm * 0.45 + ratioNorm * 0.2 + peakNorm * 0.35;
  };

  scored.sort((a, b) => {
    const diff = scoreOf(b) - scoreOf(a);
    if (Math.abs(diff) > 1e-6) return diff;
    if (b.chatPeak !== a.chatPeak) return b.chatPeak - a.chatPeak;
    if (b.chatSpike !== a.chatSpike) return b.chatSpike - a.chatSpike;
    return a.seconds - b.seconds;
  });

  const best = scored[0];
  return {
    maxChatPerMin,
    avgChatPerMin,
    topHighlight: best
      ? {
          seconds: best.seconds,
          time: best.time,
          label: best.label,
          count: best.count,
          chatPeak: best.chatPeak,
          chatSpike: best.chatSpike,
        }
      : null,
  };
}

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
  const seriesMap = Object.fromEntries(
    Object.entries(cfg.seriesMap || {}).map(([cat, series]) => [
      normalizeCategory(cat),
      series,
    ])
  );
  const isGameSeriesCategory = (cat) => (seriesMap[cat] ?? 'その他') !== 'その他';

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

  const matchAll = (text) => {
    const norm = String(text || '').normalize('NFKC').trim();
    if (!norm) return [];
    const lower = norm
      .toLowerCase()
      .replace(/歌枠のお礼/g, '     ')
      .replace(/#?キズナアイ\d*周年/g, (m) => ' '.repeat(m.length));
    const consumed = new Array(lower.length).fill(false);
    const found = [];

    for (const r of rules) {
      const len = r.kwLower.length;
      if (len === 0) continue;
      let pos = 0;
      while (pos <= lower.length - len) {
        const idx = lower.indexOf(r.kwLower, pos);
        if (idx === -1) break;
        let overlaps = false;
        for (let k = idx; k < idx + len; k += 1) {
          if (consumed[k]) {
            overlaps = true;
            break;
          }
        }
        if (!overlaps) {
          if (!found.includes(r.cat)) found.push(r.cat);
          for (let k = idx; k < idx + len; k += 1) consumed[k] = true;
        }
        pos = idx + 1;
      }
    }
    return found;
  };

  return (videoId, rawTitle) => {
    const m = manual.get(videoId.trim());
    if (m && (available.size === 0 || available.has(m))) return [m];
    const title = String(rawTitle || '').trim();
    if (!title) return ['☕ 雑談'];

    const cleanedTitle = title.replace(/【[^】]*電撃ニコ[^】]*】/g, ' ').trim();
    const brackets = cleanedTitle.match(/【([^】]+)】/g);
    const bracketText = brackets ? brackets.map((b) => b.slice(1, -1)).join(' ') : '';

    const fromBracket = bracketText ? matchAll(bracketText) : [];
    const fromTitle = matchAll(cleanedTitle);

    const combined = [];
    let hasGameCategory = false;
    const tryPush = (cat) => {
      if (combined.includes(cat)) return;
      if (isGameSeriesCategory(cat)) {
        if (hasGameCategory) return;
        hasGameCategory = true;
      }
      combined.push(cat);
    };

    for (const cat of fromBracket) tryPush(cat);
    for (const cat of fromTitle) tryPush(cat);

    return combined.length > 0 ? combined : ['☕ 雑談'];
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
    let duration = 0;
    let timestampCount = 0;
    let maxChatPerMin = 0;
    let avgChatPerMin = 0;
    let topHighlight = null;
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
      if (typeof json.duration === 'number' && Number.isFinite(json.duration) && json.duration > 0) {
        duration = Math.floor(json.duration);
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
          if (Array.isArray(ts.moods)) {
            tsTuples.push([seconds, time, ts.label, count, encodeMoodBitmask(ts.moods)]);
          } else {
            tsTuples.push([seconds, time, ts.label, count]);
          }
        }
      }
      const stats = summarizeHeatmapAndTopHighlight(json.heatmapData, tsTuples);
      maxChatPerMin = stats.maxChatPerMin;
      avgChatPerMin = stats.avgChatPerMin;
      topHighlight = stats.topHighlight;
    } catch {
      // 読み込み失敗時はフォールバック
    }

    const fallbackDate = publishedAt || collectedAt || '1970-01-01T00:00:00.000Z';
    const matchedCategories = classify(videoId, title);
    archives.push({
      videoId,
      title,
      publishedAt,
      updatedAt: fallbackDate,
      collectedAt: collectedAt || fallbackDate,
      timestampCount,
      category: matchedCategories[0] ?? '☕ 雑談',
      ...(matchedCategories.length > 1 ? { categories: matchedCategories } : {}),
      ...(duration > 0 ? { duration } : {}),
      ...(maxChatPerMin > 0 ? { maxChatPerMin, avgChatPerMin } : {}),
      ...(topHighlight ? { topHighlight } : {}),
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
    const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(tmpPath, serialized, 'utf-8');
    fs.renameSync(tmpPath, filePath);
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
