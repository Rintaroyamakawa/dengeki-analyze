import { formatSecondsToTimestamp } from '@/lib/format';
import { isExcludedHighlightLabel } from '@/lib/highlightFilter';
import type { PreparedSearchEntry } from '@/features/archives/CrossSearchPanel';
import type { ArchiveDetail, ArchiveItem, HeatmapItem, TimestampItem } from '@/types/archive';

export type DigestClipItem = {
  id: string;
  videoId: string;
  videoTitle: string;
  seconds: number;
  startSeconds: number;
  time: string;
  label: string;
  chatPeak: number;
  voteCount: number;
  clipDurationSec: number;
};

export type DigestCourseId = 'laugh' | 'hype' | 'voice' | 'talk';

export type DigestStarterCourse = {
  id: DigestCourseId;
  emoji: string;
  title: string;
  subtitle: string;
  badge: string;
  accentClass: string;
  keywords: string[];
};

export const DEFAULT_DIGEST_CLIP_DURATION_SEC = 35;
export const DIGEST_PREROLL_SECONDS = 3;
export const MIN_DIGEST_CLIP_DURATION_SEC = 15;
export const MAX_DIGEST_CLIP_DURATION_SEC = 75;

/**
 * 次のタイムスタンプまでの間隔（方法1）＋ ライブチャット量（10秒刻み優先／1分刻みフォールバック）の落ち着きポイント（方法2）
 * から、その見どころシーンの自然な再生尺（15〜75秒）を自動推定する。
 */
export function estimateAdaptiveClipDurationSec(params: {
  seconds: number;
  timestamps?: TimestampItem[];
  heatmapData?: HeatmapItem[];
  chatBuckets10s?: number[];
}): number {
  const safeSec = Math.max(0, Math.floor(params.seconds || 0));
  let estimatedSec = DEFAULT_DIGEST_CLIP_DURATION_SEC;

  const buckets10s = Array.isArray(params.chatBuckets10s)
    ? params.chatBuckets10s
    : null;

  if (buckets10s && buckets10s.length > 0) {
    // 方法2A：裏の10秒刻みチャットデータで ±10秒精度の終了点を推定
    const startIdx = Math.max(0, Math.floor(safeSec / 10));
    const winStart = Math.max(0, startIdx - 18);
    const winEnd = Math.min(buckets10s.length - 1, startIdx + 18);
    let sum = 0;
    let cnt = 0;
    for (let i = winStart; i <= winEnd; i += 1) {
      const v = Math.max(0, Number(buckets10s[i]) || 0);
      sum += v;
      cnt += 1;
    }
    const baseline = Math.max(0.5, cnt > 0 ? sum / cnt : 0.5);

    // 開始から30秒以内のピーク10秒バケットを特定
    let peakIdx = startIdx;
    let peakVal = 0;
    const peakScanEnd = Math.min(buckets10s.length - 1, startIdx + 3);
    for (let i = startIdx; i <= peakScanEnd; i += 1) {
      const v = Math.max(0, Number(buckets10s[i]) || 0);
      if (v >= peakVal) {
        peakVal = v;
        peakIdx = i;
      }
    }

    if (peakVal > 0) {
      const calmThreshold = Math.max(baseline * 1.25, peakVal * 0.35);
      const maxScanIdx = Math.min(
        buckets10s.length - 1,
        startIdx + Math.ceil(MAX_DIGEST_CLIP_DURATION_SEC / 10)
      );
      let calmStreak = 0;
      let endIdx = maxScanIdx;
      for (let i = peakIdx + 1; i <= maxScanIdx; i += 1) {
        const v = Math.max(0, Number(buckets10s[i]) || 0);
        if (v <= calmThreshold) {
          calmStreak += 1;
          if (calmStreak >= 2) {
            // 落ち着き始めたバケット直前まで＋余韻5秒
            endIdx = i - 1;
            break;
          }
        } else {
          calmStreak = 0;
        }
      }
      estimatedSec = (endIdx - startIdx) * 10 + 5;
    }
  } else if (Array.isArray(params.heatmapData) && params.heatmapData.length > 0) {
    // 方法2B：1分刻みチャットデータで盛り上がりの持続分数から伸縮
    const hmMap = new Map<number, number>();
    let nonZeroSum = 0;
    let nonZeroCount = 0;
    for (const h of params.heatmapData) {
      if (typeof h?.minute === 'number' && typeof h?.count === 'number') {
        const c = Math.max(0, h.count);
        hmMap.set(h.minute, (hmMap.get(h.minute) ?? 0) + c);
        if (c > 0) {
          nonZeroSum += c;
          nonZeroCount += 1;
        }
      }
    }
    const baseline = Math.max(3, nonZeroCount > 0 ? nonZeroSum / nonZeroCount : 5);
    const m = Math.floor(safeSec / 60);
    const c0 = hmMap.get(m) ?? 0;
    const c1 = hmMap.get(m + 1) ?? 0;
    const c2 = hmMap.get(m + 2) ?? 0;
    const peak = Math.max(c0, c1);

    if (
      peak > 0 &&
      c1 >= Math.max(baseline * 1.4, peak * 0.52) &&
      c2 >= Math.max(baseline * 1.35, peak * 0.45)
    ) {
      estimatedSec = 65;
    } else if (peak > 0 && c1 >= Math.max(baseline * 1.35, peak * 0.45)) {
      estimatedSec = 50;
    } else if (c0 > 0 && c1 <= baseline * 1.15) {
      estimatedSec = 25;
    } else {
      estimatedSec = DEFAULT_DIGEST_CLIP_DURATION_SEC;
    }
  }

  // 方法1：次のタイムスタンプまでの間隔で上限カット（次の話題へダラダラ跨がない）
  if (Array.isArray(params.timestamps) && params.timestamps.length > 1) {
    let nextSec: number | null = null;
    for (const ts of params.timestamps) {
      const s = Math.floor(ts?.seconds || 0);
      if (s > safeSec + 5 && (nextSec === null || s < nextSec)) {
        nextSec = s;
      }
    }
    if (nextSec !== null) {
      const gap = nextSec - safeSec;
      if (gap < estimatedSec) {
        estimatedSec = Math.max(MIN_DIGEST_CLIP_DURATION_SEC, gap - 1);
      }
    }
  }

  return Math.min(
    MAX_DIGEST_CLIP_DURATION_SEC,
    Math.max(MIN_DIGEST_CLIP_DURATION_SEC, Math.round(estimatedSec))
  );
}

export const DIGEST_STARTER_COURSES: DigestStarterCourse[] = [
  {
    id: 'laugh',
    emoji: '🔥',
    title: 'まずは伝説の笑いから',
    subtitle: '落下・PON・フラグ回収の爆笑シーンを3分で一気見！',
    badge: '初見おすすめ',
    accentClass: 'border-l-[#FF7C60]',
    keywords: ['落下', '転落', 'PON', 'ポン', 'フラグ', '回収', 'ミュート', '爆笑', '悲鳴', '絶叫', 'やらか'],
  },
  {
    id: 'hype',
    emoji: '🏆',
    title: '胸アツ神プレイ＆クリア',
    subtitle: 'マリオ・ゼルダ・ポケモンの激アツ突破と感動の瞬間！',
    badge: '神回凝縮',
    accentClass: 'border-l-[#F2D47E]',
    keywords: ['クリア', '討伐', '撃破', 'ゴール', 'ドン勝', '勝利', '神', '奇跡', '急所', '突破'],
  },
  {
    id: 'voice',
    emoji: '🎤',
    title: '歌声＆モノマネ名場面',
    subtitle: 'ゲーム中のプチ歌・アカペラ・モノマネ＆囁きを3分で堪能！',
    badge: '声の魅力',
    accentClass: 'border-l-[#1E6D85]',
    keywords: ['歌', 'アカペラ', '熱唱', 'モノマネ', 'ものまね', '声真似', '囁', 'ささやき', 'ASMR'],
  },
  {
    id: 'talk',
    emoji: '☕',
    title: '人柄がわかる雑談・記念回',
    subtitle: '初配信・新年・マシュマロなどニコの素顔がわかる3分！',
    badge: '推し入門',
    accentClass: 'border-l-[#352C4E]',
    keywords: ['自己紹介', 'あけまして', 'マシュマロ', 'おみくじ', '告白', 'エレメイト', 'ありがとう', 'かわいい', '可愛い'],
  },
];

function isDigestExcludedLabel(label: string): boolean {
  const trimmed = label.trim();
  if (!trimmed) return true;
  if (isExcludedHighlightLabel(trimmed)) return true;
  if (/^[∟└┣├┗]/.test(trimmed)) return true;
  if (/^(配信開始|開始|待機|おつ|エンディング|ED|OP|挨拶|スパチャ読み)/i.test(trimmed)) {
    return true;
  }
  return false;
}

/**
 * 1つの配信詳細データから、チャット爆発＆複数人登録スコアをもとに
 * 最低3分以上間隔を空けた最大6シーン（各35秒＝約3分）のダイジェストを時系列順で生成する。
 */
export function buildArchiveDigestClips(
  detail: ArchiveDetail,
  maxClips = 6,
  clipDurationSec = DEFAULT_DIGEST_CLIP_DURATION_SEC
): DigestClipItem[] {
  const timestamps = Array.isArray(detail.timestamps) ? detail.timestamps : [];
  if (timestamps.length === 0) return [];

  const hmMap = new Map<number, number>();
  for (const h of detail.heatmapData ?? []) {
    if (typeof h?.minute === 'number' && typeof h?.count === 'number') {
      hmMap.set(h.minute, (hmMap.get(h.minute) ?? 0) + h.count);
    }
  }

  const eligible = timestamps.filter((t) => !isDigestExcludedLabel(t.label || ''));
  const pool = eligible.length > 0 ? eligible : timestamps;

  const scored = pool
    .map((t) => {
      const sec = Math.max(0, Math.floor(t.seconds || 0));
      const m = Math.floor(sec / 60);
      const chatPeak = Math.max(hmMap.get(m) ?? 0, hmMap.get(m + 1) ?? 0);
      const voteCount = Math.max(1, t.count || 1);
      const score = chatPeak * 2 + voteCount * 25;
      return {
        seconds: sec,
        time: t.time || formatSecondsToTimestamp(sec),
        label: t.label || `${formatSecondsToTimestamp(sec)} の見どころ`,
        chatPeak,
        voteCount,
        score,
      };
    })
    .sort((a, b) => b.score - a.score || a.seconds - b.seconds);

  const minGap = (detail.duration || 0) >= 3600 ? 180 : 90;
  const picked: typeof scored = [];

  for (const item of scored) {
    if (picked.every((p) => Math.abs(p.seconds - item.seconds) >= minGap)) {
      picked.push(item);
      if (picked.length >= maxClips) break;
    }
  }

  // 間隔条件で数が足りない場合は緩めて補完
  if (picked.length < Math.min(3, scored.length)) {
    for (const item of scored) {
      if (picked.some((p) => Math.abs(p.seconds - item.seconds) < 30)) continue;
      picked.push(item);
      if (picked.length >= Math.min(maxClips, scored.length)) break;
    }
  }

  picked.sort((a, b) => a.seconds - b.seconds);

  return picked.map((p) => {
    const adaptiveSec = estimateAdaptiveClipDurationSec({
      seconds: p.seconds,
      timestamps,
      heatmapData: detail.heatmapData,
      chatBuckets10s: detail.chatBuckets10s,
    });
    return {
      id: `${detail.videoId}_${p.seconds}`,
      videoId: detail.videoId,
      videoTitle: detail.title || 'アーカイブ配信',
      seconds: p.seconds,
      startSeconds: Math.max(0, p.seconds - DIGEST_PREROLL_SECONDS),
      time: p.time,
      label: p.label,
      chatPeak: p.chatPeak,
      voteCount: p.voteCount,
      clipDurationSec: adaptiveSec || clipDurationSec,
    };
  });
}

/**
 * テーマ別「初見さん用3分入門コース」の6クリップ（1配信1枠で多様性を確保）を構築する。
 */
export function buildStarterCourseDigestClips(
  course: DigestStarterCourse,
  archives: ArchiveItem[],
  searchEntries: PreparedSearchEntry[],
  maxClips = 6,
  clipDurationSec = DEFAULT_DIGEST_CLIP_DURATION_SEC
): DigestClipItem[] {
  const archiveMap = new Map(archives.map((a) => [a.videoId, a]));
  const lowerKws = course.keywords.map((k) => k.toLowerCase());

  const bestPerVideo = new Map<
    string,
    DigestClipItem & { score: number }
  >();

  for (const entry of searchEntries) {
    const arch = archiveMap.get(entry.videoId);
    const maxChat = arch?.maxChatPerMin ?? 0;

    for (const ts of entry.timestamps) {
      if (isDigestExcludedLabel(ts.label)) continue;
      const lower = ts.label.toLowerCase();
      if (!lowerKws.some((k) => lower.includes(k))) continue;

      const voteCount = Math.max(1, ts.count || 1);
      const isTopMatch =
        arch?.topHighlight && Math.abs(arch.topHighlight.seconds - ts.seconds) <= 60;
      const chatBoost = isTopMatch
        ? (arch?.topHighlight?.chatPeak ?? maxChat) * 2.5
        : maxChat * 0.6;
      const score = voteCount * 35 + chatBoost;

      const prev = bestPerVideo.get(entry.videoId);
      if (!prev || score > prev.score) {
        bestPerVideo.set(entry.videoId, {
          id: `${entry.videoId}_${ts.seconds}`,
          videoId: entry.videoId,
          videoTitle: entry.title,
          seconds: ts.seconds,
          startSeconds: Math.max(0, ts.seconds - DIGEST_PREROLL_SECONDS),
          time: ts.time,
          label: ts.label,
          chatPeak: isTopMatch ? arch?.topHighlight?.chatPeak ?? maxChat : maxChat,
          voteCount,
          clipDurationSec,
          score,
        });
      }
    }
  }

  const ranked = Array.from(bestPerVideo.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, maxClips);

  // searchEntries 未読込時のフォールバック：index.json の topHighlight から即座に構築
  if (ranked.length === 0) {
    return archives
      .filter((a) => a.topHighlight && (a.topHighlight.chatPeak ?? 0) > 0)
      .sort((a, b) => (b.topHighlight?.chatPeak ?? 0) - (a.topHighlight?.chatPeak ?? 0))
      .slice(0, maxClips)
      .map((a) => {
        const h = a.topHighlight!;
        return {
          id: `${a.videoId}_${h.seconds}`,
          videoId: a.videoId,
          videoTitle: a.title,
          seconds: h.seconds,
          startSeconds: Math.max(0, h.seconds - DIGEST_PREROLL_SECONDS),
          time: h.time,
          label: h.label,
          chatPeak: h.chatPeak,
          voteCount: Math.max(1, h.count ?? 1),
          clipDurationSec,
        };
      });
  }

  return ranked.map((item) => ({
    id: item.id,
    videoId: item.videoId,
    videoTitle: item.videoTitle,
    seconds: item.seconds,
    startSeconds: item.startSeconds,
    time: item.time,
    label: item.label,
    chatPeak: item.chatPeak,
    voteCount: item.voteCount,
    clipDurationSec: item.clipDurationSec,
  }));
}
