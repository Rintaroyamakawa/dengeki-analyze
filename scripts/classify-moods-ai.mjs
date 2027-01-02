import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const DATA_DIR = path.join(process.cwd(), 'public', 'data');
const ENV_LOCAL_PATH = path.join(process.cwd(), '.env.local');
const BUILD_INDEXES_SCRIPT = path.join(process.cwd(), 'scripts', 'build-indexes.mjs');

const RESERVED_FILES = new Set([
  'index.json',
  'search-index.json',
  'archives.json',
  '_sync-state.json',
]);

const VALID_MOODS = ['godplay', 'scream', 'voice', 'sing', 'pon', 'cute'];
const VALID_MOOD_SET = new Set(VALID_MOODS);

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_BATCH_SIZE = 150;
const DEFAULT_DELAY_MS = 4200;

function loadEnvLocalIfPresent() {
  if (!fs.existsSync(ENV_LOCAL_PATH)) return;
  try {
    const raw = fs.readFileSync(ENV_LOCAL_PATH, 'utf-8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!(key in process.env) || !process.env[key]) {
        process.env[key] = val;
      }
    }
  } catch {
    // ignore .env.local parse errors
  }
}

function parseCliArgs(argv) {
  const opts = {
    force: false,
    optional: false,
    dryRun: false,
    noIndex: false,
    limit: Infinity,
    videoId: null,
    delayMs: DEFAULT_DELAY_MS,
    batchSize: DEFAULT_BATCH_SIZE,
    model: process.env.GEMINI_MOOD_MODEL || DEFAULT_MODEL,
  };

  for (const arg of argv) {
    if (arg === '--force') {
      opts.force = true;
    } else if (arg === '--only-unclassified') {
      opts.force = false;
    } else if (arg === '--optional') {
      opts.optional = true;
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg === '--no-index') {
      opts.noIndex = true;
    } else if (arg.startsWith('--limit=')) {
      const n = Number(arg.slice('--limit='.length));
      if (Number.isFinite(n) && n > 0) opts.limit = Math.floor(n);
    } else if (arg.startsWith('--video=')) {
      opts.videoId = arg.slice('--video='.length).trim() || null;
    } else if (arg.startsWith('--delay-ms=')) {
      const n = Number(arg.slice('--delay-ms='.length));
      if (Number.isFinite(n) && n >= 0) opts.delayMs = Math.floor(n);
    } else if (arg.startsWith('--batch-size=')) {
      const n = Number(arg.slice('--batch-size='.length));
      if (Number.isFinite(n) && n >= 10 && n <= 200) opts.batchSize = Math.floor(n);
    } else if (arg.startsWith('--model=')) {
      const m = arg.slice('--model='.length).trim();
      if (m) opts.model = m;
    }
  }

  return opts;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function writeJsonAtomicSync(filePath, data) {
  const serialized = JSON.stringify(data, null, 2);
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmpPath, serialized, 'utf-8');
  fs.renameSync(tmpPath, filePath);
}

const SYSTEM_INSTRUCTION = `あなたはVTuber「電撃ニコ」の配信アーカイブの見どころ（タイムスタンプ）を、6つの「気分タグ」に文脈ベースで正確に分類する専門アナリストです。

## 6つの気分タグ定義（該当するものだけ付与。複数該当は最大2〜3個まで。どれも当てはまらない雑談・探索・普通の進行は出力に含めない）

1. "godplay"（🏆 神プレイ・クリア）
   - 対象: 強敵・ボス撃破、コース／ゲーム／謎解きクリア達成、ナイス回避・神復帰・ファインプレー・奇跡的な勝利・上手すぎるプレイ・逆転勝利など、実際に成功・達成したプレイ名場面。
   - 除外（付けない）: 「神社」「神殿」「アッチーニャ神」「死神」「破壊神」「精神」「神経衰弱」など単語の一致だけのもの。「クリア後」「クリアしたら〜」「クリアするまでやめない」「クリアの平均時間」「クリアに近づいたが落下」など未達成や雑談。単なる「ナイスキル」のみの通常キル・通常のポケモン進化など日常的な進行（ただし「ジーニアスなナイスキル」「ナイスなヘッショキル」等の際立った好プレイは対象）。

2. "scream"（😱 悲鳴・絶叫）
   - 対象: 悲鳴、絶叫、大絶叫、発狂、全力の「うぎゃー！」「ふぎゃー！」等の叫び、ホラー展開や予想外の敵・ハプニングに本気でビビって叫ぶリアクション。
   - 除外（付けない）: 「ビビアン」（キャラ名）、「ギャップ」「ギャグ」「まんじゅう怖い」「好きな映画（ホラー）」「テレサのホラーハウス（ステージ名だけの記述）」など叫んでいないもの。

3. "voice"（🎭 モノマネ・声芸）
   - 対象: キャラや先輩のモノマネ・声真似、イケボ・カワボ・低音ボイス・ツンデレボイス・囁きボイス、ASMR実演（咀嚼音・囁き等）。
   - 除外（付けない）: 「ASMR配信は首に負担かかる話」のような実演ではない雑談。

4. "sing"（🎤 プチ歌・歌枠）
   - 対象: 実際に歌っているシーン（歌枠の歌唱、アカペラ、鼻歌、替え歌、ラップ歌唱、熱唱、ハモリ、即興ソング、お歌タイム）。
   - 除外（付けない）: 「歌みたのお知らせ」「歌みたは○○のおかげ」「歌えない」「歌詞の確認」「演歌だと判明」「短歌」や、曲・ラップについての感想・雑談（「〜に脳焼かれる」「〜聞くと蘇る」等）など実際に歌っていない話題。

5. "pon"（🤦 PON・フラグ回収）
   - 対象: 開幕ミュート芸・ミュートに気づかない、PON（うっかりやらかし・誤操作・技選択ミス・アイテムミス・誤字・噛み）、見事なフラグ回収・伏線回収、大事故やらかし。
   - 除外（付けない）: 「ミステリーハウス」「ミスド」「マダミス」「Pierpont」「カコンデポン」「フルーツポンチ」「噛み締める」「チンチラに噛まれた」など単語の一致だけのもの。

6. "cute"（💖 かわいい・癒し）
   - 対象: 電撃ニコ本人やリアクションが「かわいい」「癒し」「照れる」「ツンデレ・デレ」「てぇてぇ」と愛でられているシーン、癒しセリフ。
   - 除外（付けない）: 「シンデレラ」（童話・ネタ話）、「可愛い子をイジワルしたい」等の雑談一般論、通常のポケモン進化のみの記述。

## 出力ルール
- 入力された番号付きリスト（0始まり）のうち、**1つ以上の気分タグに明確に該当する項目だけ**を matches 配列に含めてください。
- 迷う微妙な項目や普通の進行・雑談は **含めない（厳しめ・ハズレなし優先）** でください。
- 必ず配信タイトル（ゲーム名や配信内容）の文脈を踏まえて判断してください。`;

async function callGeminiClassifyBatch({ apiKey, model, videoTitle, category, batch }) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;

  const lines = batch.map((item, idx) => `${idx}: [${item.time}] ${item.label}`).join('\n');
  const userPrompt = [
    `配信タイトル: ${videoTitle}`,
    category ? `カテゴリ: ${category}` : '',
    `対象件数: ${batch.length}件`,
    '',
    'タイムスタンプ一覧:',
    lines,
  ]
    .filter(Boolean)
    .join('\n');

  const body = {
    systemInstruction: {
      parts: [{ text: SYSTEM_INSTRUCTION }],
    },
    contents: [
      {
        role: 'user',
        parts: [{ text: userPrompt }],
      },
    ],
    generationConfig: {
      temperature: 0,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          matches: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                i: { type: 'INTEGER' },
                m: {
                  type: 'ARRAY',
                  items: {
                    type: 'STRING',
                    enum: VALID_MOODS,
                  },
                },
              },
              required: ['i', 'm'],
            },
          },
        },
        required: ['matches'],
      },
    },
  };

  let lastErr = null;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(body),
      });

      if (res.status === 429 || res.status === 500 || res.status === 503) {
        const retryAfterHeader = Number(res.headers.get('retry-after'));
        const errText = await res.text().catch(() => '');
        const retryDelayMatch = errText.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/);
        const retryDelaySec = retryDelayMatch ? Number(retryDelayMatch[1]) : 0;
        const waitMs =
          Number.isFinite(retryAfterHeader) && retryAfterHeader > 0
            ? (retryAfterHeader + 2) * 1000
            : retryDelaySec > 0
            ? Math.min(70000, Math.ceil(retryDelaySec + 2) * 1000)
            : res.status === 429
            ? Math.min(65000, 15000 * (attempt + 1))
            : Math.min(30000, 2500 * 2 ** attempt);
        console.warn(
          `  [Retry ${attempt + 1}/6] HTTP ${res.status} -> ${Math.round(waitMs / 1000)}秒待機`
        );
        await sleep(waitMs);
        continue;
      }

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        const err = new Error(`Gemini API HTTP ${res.status}: ${errText.slice(0, 400)}`);
        err.fatal = res.status >= 400 && res.status < 500 && res.status !== 429;
        throw err;
      }

      const json = await res.json();
      const candidateText = json?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (typeof candidateText !== 'string' || !candidateText.trim()) {
        throw new Error('Gemini API returned empty content');
      }

      const parsed = JSON.parse(candidateText);
      if (!parsed || !Array.isArray(parsed.matches)) {
        throw new Error('Gemini API JSON missing matches array');
      }

      const resultByIndex = new Map();
      for (const entry of parsed.matches) {
        if (!entry || typeof entry.i !== 'number' || !Array.isArray(entry.m)) continue;
        const idx = Math.floor(entry.i);
        if (idx < 0 || idx >= batch.length) continue;
        const cleaned = Array.from(
          new Set(entry.m.filter((tag) => typeof tag === 'string' && VALID_MOOD_SET.has(tag)))
        );
        if (cleaned.length > 0) {
          resultByIndex.set(idx, cleaned);
        }
      }
      return resultByIndex;
    } catch (err) {
      lastErr = err;
      if (err?.fatal) break;
      if (attempt < 5) {
        const waitMs = 2500 * 2 ** Math.min(attempt, 3);
        console.warn(`  [Retry ${attempt + 1}/6] ${err.message} -> ${waitMs}ms 待機`);
        await sleep(waitMs);
      }
    }
  }

  throw lastErr || new Error('Gemini classification failed after retries');
}

async function main() {
  loadEnvLocalIfPresent();
  const opts = parseCliArgs(process.argv.slice(2));

  if (!fs.existsSync(DATA_DIR)) {
    console.log('public/data が存在しないためスキップしました。');
    return;
  }

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey && !opts.dryRun) {
    if (opts.optional) {
      console.log(
        '[classify-moods-ai] GEMINI_API_KEY が未設定のためスキップしました（フロント側はルール判定へ自動フォールバックします）。'
      );
      return;
    }
    console.error('[classify-moods-ai] エラー: GEMINI_API_KEY が設定されていません。');
    console.error('1. Google AI Studio (https://aistudio.google.com/apikey) でAPIキーを発行');
    console.error('2. .env.local に GEMINI_API_KEY=AIza... を追記');
    console.error('3. npm run classify:moods -- --limit=5 でテスト実行してください。');
    process.exitCode = 1;
    return;
  }

  const allFiles = fs
    .readdirSync(DATA_DIR)
    .filter((f) => {
      const lower = f.toLowerCase();
      return lower.endsWith('.json') && !RESERVED_FILES.has(lower);
    })
    .sort();

  const targetFiles = opts.videoId
    ? allFiles.filter((f) => f === `${opts.videoId}.json`)
    : allFiles;

  const jobs = [];
  for (const file of targetFiles) {
    const filePath = path.join(DATA_DIR, file);
    try {
      const detail = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      if (!Array.isArray(detail.timestamps) || detail.timestamps.length === 0) continue;

      const targetIndices = [];
      for (let i = 0; i < detail.timestamps.length; i += 1) {
        const ts = detail.timestamps[i];
        if (!ts || typeof ts.label !== 'string' || !ts.label.trim()) continue;
        if (opts.force || !Array.isArray(ts.moods)) {
          targetIndices.push(i);
        }
      }

      if (targetIndices.length > 0) {
        jobs.push({
          file,
          filePath,
          videoId: detail.videoId || file.replace(/\.json$/i, ''),
          title: detail.title || file,
          category: detail.category || '',
          publishedAt: detail.publishedAt || detail.collectedAt || '',
          targetIndices,
        });
      }
    } catch {
      // skip malformed JSON
    }
  }

  // 新しい配信から順に処理（途中で止まっても最新配信から反映される）
  jobs.sort((a, b) => {
    const ta = new Date(a.publishedAt || 0).getTime() || 0;
    const tb = new Date(b.publishedAt || 0).getTime() || 0;
    return tb - ta;
  });

  const selectedJobs = jobs.slice(0, opts.limit);
  const totalTimestamps = selectedJobs.reduce((sum, j) => sum + j.targetIndices.length, 0);

  console.log(
    `[classify-moods-ai] 対象: ${selectedJobs.length}配信 / ${totalTimestamps}タイムスタンプ` +
      (jobs.length > selectedJobs.length ? ` (全未分類 ${jobs.length}配信中)` : '') +
      ` | model=${opts.model}`
  );

  if (selectedJobs.length === 0) {
    console.log('[classify-moods-ai] 未分類のタイムスタンプはありません。');
    return;
  }

  if (opts.dryRun) {
    for (const j of selectedJobs.slice(0, 10)) {
      console.log(`  - ${j.videoId}: ${j.targetIndices.length}件 (${j.title})`);
    }
    if (selectedJobs.length > 10) {
      console.log(`  ... 他 ${selectedJobs.length - 10}配信`);
    }
    return;
  }

  let updatedVideos = 0;
  let classifiedCount = 0;
  const moodTotals = Object.fromEntries(VALID_MOODS.map((m) => [m, 0]));

  for (let jobIdx = 0; jobIdx < selectedJobs.length; jobIdx += 1) {
    const job = selectedJobs[jobIdx];
    const detail = JSON.parse(fs.readFileSync(job.filePath, 'utf-8'));

    console.log(
      `[${jobIdx + 1}/${selectedJobs.length}] ${job.videoId} (${job.targetIndices.length}件) ${job.title.slice(0, 50)}`
    );

    let videoChanged = false;

    for (let offset = 0; offset < job.targetIndices.length; offset += opts.batchSize) {
      const sliceIndices = job.targetIndices.slice(offset, offset + opts.batchSize);
      const batch = sliceIndices.map((tsIdx) => ({
        time: detail.timestamps[tsIdx].time || '',
        label: detail.timestamps[tsIdx].label || '',
      }));

      const matchesMap = await callGeminiClassifyBatch({
        apiKey,
        model: opts.model,
        videoTitle: job.title,
        category: job.category,
        batch,
      });

      for (let b = 0; b < sliceIndices.length; b += 1) {
        const tsIdx = sliceIndices[b];
        const moods = matchesMap.get(b) || [];
        detail.timestamps[tsIdx].moods = moods;
        for (const tag of moods) moodTotals[tag] += 1;
        classifiedCount += 1;
        videoChanged = true;
      }

      const hasMoreBatches =
        offset + opts.batchSize < job.targetIndices.length ||
        jobIdx + 1 < selectedJobs.length;
      if (hasMoreBatches && opts.delayMs > 0) {
        await sleep(opts.delayMs);
      }
    }

    if (videoChanged) {
      writeJsonAtomicSync(job.filePath, detail);
      updatedVideos += 1;
    }
  }

  console.log(
    `[classify-moods-ai] 完了: ${updatedVideos}配信 / ${classifiedCount}タイムスタンプ分類済み`
  );
  console.log(
    `[classify-moods-ai] タグ別件数: ${VALID_MOODS.map((m) => `${m}=${moodTotals[m]}`).join(', ')}`
  );

  if (updatedVideos > 0 && !opts.noIndex && fs.existsSync(BUILD_INDEXES_SCRIPT)) {
    console.log('[classify-moods-ai] search-index.json を再生成しています...');
    execFileSync(process.execPath, [BUILD_INDEXES_SCRIPT], { stdio: 'inherit' });
  }
}

main().catch((err) => {
  const isOptional = process.argv.includes('--optional');
  if (isOptional) {
    console.warn(
      '[classify-moods-ai] AI分類でエラーが発生しましたが --optional 指定のため続行します（フロント側はルール判定へ自動フォールバック）:',
      err?.message || err
    );
    process.exitCode = 0;
    return;
  }
  console.error('[classify-moods-ai] 失敗:', err);
  process.exitCode = 1;
});
