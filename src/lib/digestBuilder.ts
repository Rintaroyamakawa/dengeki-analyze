import { formatSecondsToTimestamp } from '@/lib/format';
import { isExcludedHighlightLabel } from '@/lib/highlightFilter';
import type { PreparedSearchEntry } from '@/features/archives/CrossSearchPanel';
import type { ArchiveDetail, ArchiveItem } from '@/types/archive';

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

  return picked.map((p) => ({
    id: `${detail.videoId}_${p.seconds}`,
    videoId: detail.videoId,
    videoTitle: detail.title || 'アーカイブ配信',
    seconds: p.seconds,
    startSeconds: Math.max(0, p.seconds - DIGEST_PREROLL_SECONDS),
    time: p.time,
    label: p.label,
    chatPeak: p.chatPeak,
    voteCount: p.voteCount,
    clipDurationSec,
  }));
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
