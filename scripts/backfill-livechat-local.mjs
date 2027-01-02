import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const DATA_DIR = path.join(REPO_ROOT, 'public', 'data');
const SYNC_STATE_PATH = path.join(DATA_DIR, '_sync-state.json');
const LOG_DIR = path.join(REPO_ROOT, 'logs');
const LOG_FILE = path.join(LOG_DIR, 'local-chat-backfill.log');
const LOCK_FILE = path.join(os.tmpdir(), 'nicosuko_local_chat_backfill.lock');

const RESERVED_FILES = new Set(['index.json', 'search-index.json', '_sync-state.json']);
const LOCK_STALE_MS = 25 * 60 * 1000;
const DELAY_BETWEEN_VIDEOS_MS = 800;

const args = process.argv.slice(2);
const NO_GIT = args.includes('--no-git');
const limitArg = args.find((a) => a.startsWith('--limit='));
const MAX_LIMIT = limitArg ? Number(limitArg.split('=')[1]) : 0;

function log(message) {
  const ts = new Date().toISOString();
  const line = `[${ts}] ${message}`;
  console.log(line);
  try {
    if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });
    let existing = [];
    if (fs.existsSync(LOG_FILE)) {
      existing = fs.readFileSync(LOG_FILE, 'utf8').split(/\r?\n/).filter(Boolean);
    }
    existing.push(line);
    if (existing.length > 300) {
      existing = existing.slice(existing.length - 300);
    }
    fs.writeFileSync(LOG_FILE, existing.join('\n') + '\n', 'utf8');
  } catch {
    // ignore log write failure
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function resolveExecutable(name, fallbacks = []) {
  for (const candidate of fallbacks) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return name;
}

function findWingetYtDlp() {
  const localAppData = process.env.LOCALAPPDATA || '';
  if (!localAppData) return null;
  const pkgsDir = path.join(localAppData, 'Microsoft', 'WinGet', 'Packages');
  try {
    if (!fs.existsSync(pkgsDir)) return null;
    for (const dir of fs.readdirSync(pkgsDir)) {
      if (dir.toLowerCase().startsWith('yt-dlp.yt-dlp')) {
        const exe = path.join(pkgsDir, dir, 'yt-dlp.exe');
        if (fs.existsSync(exe)) return exe;
      }
    }
  } catch {
    // ignore
  }
  const wingetLink = path.join(localAppData, 'Microsoft', 'WinGet', 'Links', 'yt-dlp.exe');
  return fs.existsSync(wingetLink) ? wingetLink : null;
}

const GIT_BIN = resolveExecutable('git', [
  'C:\\Program Files\\Git\\cmd\\git.exe',
  'C:\\Program Files (x86)\\Git\\cmd\\git.exe',
]);

const YTDLP_BIN = resolveExecutable('yt-dlp', [findWingetYtDlp()]);

function acquireLock() {
  try {
    if (fs.existsSync(LOCK_FILE)) {
      const stat = fs.statSync(LOCK_FILE);
      if (Date.now() - stat.mtimeMs < LOCK_STALE_MS) {
        return false;
      }
      fs.unlinkSync(LOCK_FILE);
    }
    fs.writeFileSync(LOCK_FILE, String(process.pid), { flag: 'wx' });
    return true;
  } catch {
    return false;
  }
}

function releaseLock() {
  try {
    if (fs.existsSync(LOCK_FILE)) fs.unlinkSync(LOCK_FILE);
  } catch {
    // ignore
  }
}

async function runGit(gitArgs) {
  const { stdout, stderr } = await execFileAsync(GIT_BIN, gitArgs, {
    cwd: REPO_ROOT,
    timeout: 2 * 60 * 1000,
    maxBuffer: 10 * 1024 * 1024,
  });
  return { stdout: stdout.trim(), stderr: stderr.trim() };
}

async function hasNonDataWorkingTreeChanges() {
  const { stdout } = await runGit(['status', '--porcelain']);
  if (!stdout) return false;
  const lines = stdout.split(/\r?\n/).filter(Boolean);
  for (const line of lines) {
    const filePath = line.slice(3).trim().replace(/^"|"$/g, '');
    if (!filePath.startsWith('public/data/')) {
      return true;
    }
  }
  return false;
}

function formatMinuteAxisLabel(minute) {
  const safe = Math.max(0, Math.floor(minute));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return h > 0 ? `${h}h${m}m` : `${m}m`;
}

function findOffsetMs(obj) {
  if (!obj || typeof obj !== 'object') return 0;
  const item = obj.item;
  const addChat = obj.addChatItemAction;
  const addChatItem = addChat?.item;

  const directCandidates = [
    obj.video_offset_time_msec,
    obj.videoOffsetTimeMsec,
    item?.video_offset_time_msec,
    item?.videoOffsetTimeMsec,
    addChatItem?.liveChatTextMessageRenderer?.videoOffsetTimeMsec,
    addChatItem?.liveChatPaidMessageRenderer?.videoOffsetTimeMsec,
    addChatItem?.liveChatMembershipItemRenderer?.videoOffsetTimeMsec,
    addChatItem?.liveChatViewerEngagementMessageRenderer?.videoOffsetTimeMsec,
  ];

  for (const val of directCandidates) {
    const num = Number(val);
    if (Number.isFinite(num) && num > 0) return num;
  }

  const visited = new Set();
  const stack = [obj];
  while (stack.length > 0) {
    const curr = stack.pop();
    if (!curr || typeof curr !== 'object' || visited.has(curr)) continue;
    visited.add(curr);
    for (const [k, v] of Object.entries(curr)) {
      if (
        (k === 'videoOffsetTimeMsec' || k === 'video_offset_time_msec') &&
        v !== undefined &&
        v !== null
      ) {
        const num = Number(v);
        if (Number.isFinite(num) && num > 0) return num;
      }
      if (v && typeof v === 'object') {
        stack.push(v);
      }
    }
  }
  return 0;
}

function parseLiveChatJsonFile(filePath) {
  const minuteMap = new Map();
  const bucket10sMap = new Map();
  let chatFetchedCount = 0;
  const raw = fs.readFileSync(filePath, 'utf8');
  const spamPattern = /#acvr|#ozeu|\bozeu\b|おぜうさいつお/i;
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    if (spamPattern.test(line)) continue;
    try {
      const parsed = JSON.parse(line);
      const offsetMs = findOffsetMs(parsed);
      if (offsetMs > 0) {
        const seconds = Math.floor(offsetMs / 1000);
        const minuteKey = Math.floor(seconds / 60);
        const bucket10sKey = Math.floor(seconds / 10);
        minuteMap.set(minuteKey, (minuteMap.get(minuteKey) ?? 0) + 1);
        bucket10sMap.set(bucket10sKey, (bucket10sMap.get(bucket10sKey) ?? 0) + 1);
        chatFetchedCount += 1;
      }
    } catch {
      // ignore malformed line
    }
  }
  return { minuteMap, bucket10sMap, chatFetchedCount };
}

function cleanupTempFiles(tmpDir, prefix) {
  try {
    if (!fs.existsSync(tmpDir)) return;
    for (const f of fs.readdirSync(tmpDir)) {
      if (f.startsWith(prefix)) {
        try {
          fs.unlinkSync(path.join(tmpDir, f));
        } catch {
          // ignore
        }
      }
    }
  } catch {
    // ignore
  }
}

async function collectLiveChatMinuteMap(videoId) {
  const minuteMap = new Map();
  const bucket10sMap = new Map();
  let chatFetchedCount = 0;
  const tmpDir = path.join(os.tmpdir(), 'dengekiniko_local_backfill_livechat');
  if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });

  const uniquePrefix = `chat_${videoId}_${Date.now()}`;
  const outTemplate = path.join(tmpDir, uniquePrefix);
  const videoUrl = `https://www.youtube.com/watch?v=${videoId}`;

  try {
    await execFileAsync(
      YTDLP_BIN,
      [
        '--skip-download',
        '--write-subs',
        '--sub-langs',
        'live_chat',
        '--no-warnings',
        '-o',
        outTemplate,
        videoUrl,
      ],
      {
        timeout: 8 * 60 * 1000,
        maxBuffer: 20 * 1024 * 1024,
      }
    );

    const chatFile = fs
      .readdirSync(tmpDir)
      .find((f) => f.startsWith(uniquePrefix) && f.endsWith('.json'));

    if (chatFile) {
      const parsed = parseLiveChatJsonFile(path.join(tmpDir, chatFile));
      parsed.minuteMap.forEach((v, k) => minuteMap.set(k, v));
      parsed.bucket10sMap.forEach((v, k) => bucket10sMap.set(k, v));
      chatFetchedCount = parsed.chatFetchedCount;
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message.split(/\r?\n/)[0] : String(err);
    log(`yt-dlp failed for ${videoId}: ${msg}`);
  } finally {
    cleanupTempFiles(tmpDir, uniquePrefix);
  }

  return { minuteMap, bucket10sMap, chatFetchedCount };
}

function computeArchiveFingerprint(detail) {
  const normalizedTs = [...(detail.timestamps || [])]
    .sort((a, b) => a.seconds - b.seconds)
    .map((t) => ({
      s: Math.floor(t.seconds || 0),
      l: (t.label || '').trim(),
      c: t.count || 1,
      a: [...(t.authors || [])].sort(),
    }));
  const hmSummary = (detail.heatmapData || [])
    .filter((h) => (h.count || 0) > 0)
    .map((h) => `${h.minute}:${h.count}`);

  const payload = JSON.stringify({
    title: detail.title || '',
    duration: Math.floor(detail.duration || 0),
    timestamps: normalizedTs,
    heatmap: hmSummary,
  });

  return crypto.createHash('sha256').update(payload).digest('hex').slice(0, 24);
}

function writeFileAtomicSync(filePath, content) {
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmpPath, content, 'utf8');
  fs.renameSync(tmpPath, filePath);
}

// 10時間超の過去アーカイブ等はYouTube側でチャットリプレイ自体が提供されない場合があるため、
// 全0配列の自動再取得は直近30日以内の配信に限定し、古い配信の無限リトライを防ぐ
const RECENT_ZERO_CHAT_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
// 配信終了直後にYouTube側のチャットリプレイが途中までしか生成されていないケースを防ぐため、
// 直近6時間以内の新着アーカイブは「末尾カバー率85%未満」または「初回取得20分後の完全性再確認」を行う
const FRESH_REVERIFY_WINDOW_MS = 6 * 60 * 60 * 1000;
const REVERIFY_MIN_INTERVAL_MS = 20 * 60 * 1000;

function sumHeatmapCount(heatmapData) {
  if (!Array.isArray(heatmapData)) return 0;
  return heatmapData.reduce((acc, b) => acc + Math.max(0, Number(b?.count) || 0), 0);
}

function getLastNonZeroChatMinute(heatmapData) {
  if (!Array.isArray(heatmapData)) return -1;
  let lastMin = -1;
  for (const b of heatmapData) {
    if ((Number(b?.count) || 0) > 0 && Number.isFinite(Number(b?.minute))) {
      lastMin = Math.max(lastMin, Number(b.minute));
    }
  }
  return lastMin;
}

function findMissingHeatmapArchives() {
  if (!fs.existsSync(DATA_DIR)) return [];
  const files = fs
    .readdirSync(DATA_DIR)
    .filter((f) => f.endsWith('.json') && !RESERVED_FILES.has(f));

  const nowMs = Date.now();
  const missing = [];
  for (const file of files) {
    const fullPath = path.join(DATA_DIR, file);
    try {
      const detail = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
      if (!detail?.videoId) continue;
      const hm = Array.isArray(detail.heatmapData) ? detail.heatmapData : [];
      const isEmpty = hm.length === 0;
      const isAllZero = !isEmpty && hm.every((b) => (b?.count || 0) === 0);
      const pubMs = detail.publishedAt ? Date.parse(detail.publishedAt) : NaN;
      const collectedMs = detail.collectedAt ? Date.parse(detail.collectedAt) : pubMs;
      const isRecent = Number.isFinite(pubMs) && nowMs - pubMs <= RECENT_ZERO_CHAT_WINDOW_MS;

      if (isEmpty || (isAllZero && isRecent)) {
        missing.push({ file, fullPath, detail, mode: 'initial' });
        continue;
      }

      // 配信直後の不完全チャット（途中まで生成）対策：直近6時間以内の新着だけ完全性チェック
      const isFresh =
        Number.isFinite(collectedMs) && nowMs - collectedMs <= FRESH_REVERIFY_WINDOW_MS;
      if (isFresh && !detail.chatVerifiedAt) {
        const lastUpdatedMs = detail.updatedAt ? Date.parse(detail.updatedAt) : 0;
        const durationMin = Math.floor((Number(detail.duration) || 0) / 60);
        const lastChatMin = getLastNonZeroChatMinute(hm);
        const isIncompleteTail =
          durationMin >= 15 && lastChatMin >= 0 && lastChatMin < durationMin * 0.85;
        const dueForReverify =
          lastUpdatedMs > 0 && nowMs - lastUpdatedMs >= REVERIFY_MIN_INTERVAL_MS;

        if (isIncompleteTail || dueForReverify) {
          missing.push({
            file,
            fullPath,
            detail,
            mode: isIncompleteTail ? 'incomplete_tail' : 'reverify',
          });
        }
      }
    } catch {
      // ignore broken json
    }
  }

  // Sort newest publishedAt first
  missing.sort((a, b) => {
    const ta = a.detail.publishedAt ? new Date(a.detail.publishedAt).getTime() : 0;
    const tb = b.detail.publishedAt ? new Date(b.detail.publishedAt).getTime() : 0;
    return tb - ta;
  });

  return MAX_LIMIT > 0 ? missing.slice(0, MAX_LIMIT) : missing;
}

async function main() {
  if (!acquireLock()) {
    log('Another local backfill instance is already running. Exiting.');
    return;
  }

  try {
    let canUseGit = !NO_GIT;
    if (canUseGit) {
      if (await hasNonDataWorkingTreeChanges()) {
        log('Detected uncommitted edits outside public/data/. Skipping git sync to protect active work.');
        canUseGit = false;
      } else {
        try {
          // リモートとローカルの HEAD が一致していれば fetch/pull を丸ごと省略して超軽量化（15分おき巡回でも負荷ゼロ）
          const [{ stdout: localSha }, { stdout: remoteLine }] = await Promise.all([
            runGit(['rev-parse', 'HEAD']),
            runGit(['ls-remote', 'origin', 'refs/heads/main']),
          ]);
          const remoteSha = remoteLine.split(/\s+/)[0] || '';
          if (!remoteSha || remoteSha !== localSha) {
            await runGit(['fetch', 'origin', 'main']);
            await runGit(['pull', '--rebase', '--autostash', 'origin', 'main']);
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message.split(/\r?\n/)[0] : String(err);
          log(`git pull skipped (${msg}); continuing locally.`);
        }
      }
    }

    const targets = findMissingHeatmapArchives();
    if (targets.length === 0) {
      log('No archives missing live chat heatmapData. Done.');
      return;
    }

    log(`Found ${targets.length} archive(s) missing heatmapData. Starting yt-dlp backfill...`);

    let syncState = null;
    try {
      if (fs.existsSync(SYNC_STATE_PATH)) {
        syncState = JSON.parse(fs.readFileSync(SYNC_STATE_PATH, 'utf8'));
      }
    } catch {
      syncState = null;
    }

    const updatedIds = [];

    for (let i = 0; i < targets.length; i++) {
      const { fullPath, detail, mode } = targets[i];
      const videoId = detail.videoId;
      const prevChatSum = sumHeatmapCount(detail.heatmapData);
      log(`[${i + 1}/${targets.length}] Fetching live_chat (${mode}) for ${videoId}...`);

      const { minuteMap, bucket10sMap, chatFetchedCount } = await collectLiveChatMinuteMap(videoId);
      const nowIso = new Date().toISOString();

      if (chatFetchedCount > 0) {
        const maxChatMin =
          minuteMap.size > 0 ? Math.max(...Array.from(minuteMap.keys())) : 0;
        const maxTsSec = Array.isArray(detail.timestamps) && detail.timestamps.length > 0
          ? Math.max(...detail.timestamps.map((t) => t.seconds || 0))
          : 0;
        const effectiveDuration = Math.max(
          Number(detail.duration) || 0,
          maxTsSec,
          (maxChatMin + 1) * 60,
          60
        );
        const totalMinutes = Math.max(1, Math.ceil(effectiveDuration / 60));

        const heatmapData = [];
        for (let m = 0; m < totalMinutes; m++) {
          heatmapData.push({
            minute: m,
            timeLabel: formatMinuteAxisLabel(m),
            count: minuteMap.get(m) ?? 0,
          });
        }

        const total10sBuckets = Math.max(1, Math.ceil(effectiveDuration / 10));
        const chatBuckets10s = new Array(total10sBuckets);
        for (let b = 0; b < total10sBuckets; b++) {
          chatBuckets10s[b] = bucket10sMap.get(b) ?? 0;
        }

        const isVerifiedComplete =
          mode !== 'initial' && chatFetchedCount <= prevChatSum;

        // 既存より増えた、または初回取得、または完全性検証完了時のみ書き込み
        if (mode === 'initial' || chatFetchedCount > prevChatSum) {
          const nextDetail = {
            ...detail,
            updatedAt: nowIso,
            duration: Math.max(Number(detail.duration) || 0, effectiveDuration > 60 ? effectiveDuration : Number(detail.duration) || 0),
            heatmapData,
            chatBuckets10s,
            ...(mode !== 'initial' && maxChatMin >= Math.floor(effectiveDuration / 60) * 0.85
              ? { chatVerifiedAt: nowIso }
              : {}),
          };

          writeFileAtomicSync(fullPath, JSON.stringify(nextDetail, null, 2));
          updatedIds.push(videoId);

          const peak = Math.max(0, ...heatmapData.map((b) => b.count));
          log(`  -> OK ${videoId} (${mode}): ${prevChatSum} -> ${chatFetchedCount} chats, ${heatmapData.length} buckets, peak=${peak}/min`);

          if (syncState?.items?.[videoId]) {
            syncState.items[videoId].lastChatCount = chatFetchedCount;
            syncState.items[videoId].lastFingerprint = computeArchiveFingerprint(nextDetail);
            syncState.items[videoId].lastCheckedAt = nowIso;
          }
        } else if (isVerifiedComplete) {
          const verifiedDetail = {
            ...detail,
            chatVerifiedAt: nowIso,
          };
          writeFileAtomicSync(fullPath, JSON.stringify(verifiedDetail, null, 2));
          log(`  -> Verified complete ${videoId}: chat count stable at ${prevChatSum}.`);
        }
      } else {
        log(`  -> No live_chat available yet for ${videoId} (chatFetchedCount=0).`);
      }

      if (i < targets.length - 1) {
        await sleep(DELAY_BETWEEN_VIDEOS_MS);
      }
    }

    if (updatedIds.length === 0) {
      log('No new live chat data retrieved this cycle.');
      return;
    }

    if (syncState) {
      writeFileAtomicSync(SYNC_STATE_PATH, JSON.stringify(syncState, null, 2));
    }

    log('Rebuilding index.json and search-index.json...');
    await execFileAsync(process.execPath, [path.join(REPO_ROOT, 'scripts', 'build-indexes.mjs')], {
      cwd: REPO_ROOT,
      timeout: 2 * 60 * 1000,
    });

    if (!canUseGit) {
      log(`Updated ${updatedIds.length} archive(s) locally (${updatedIds.join(', ')}). Git push skipped.`);
      return;
    }

    await runGit(['add', 'public/data/']);
    const { stdout: staged } = await runGit(['diff', '--cached', '--name-only']);
    if (!staged) {
      log('No staged changes in public/data/.');
      return;
    }

    const commitMsg = `chore(local-chat): backfill live chat heatmap for ${updatedIds.length} archive(s)`;
    await runGit(['commit', '-m', commitMsg]);
    await runGit(['pull', '--rebase', '--autostash', '-X', 'theirs', 'origin', 'main']);
    await runGit(['push', 'origin', 'main']);
    log(`Successfully pushed live chat backfill for: ${updatedIds.join(', ')}`);
  } catch (err) {
    log(`Unexpected error: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  } finally {
    releaseLock();
  }
}

main();
