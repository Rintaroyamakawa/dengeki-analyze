import type { HighlightSegment } from '@/lib/search';
import type { MoodTagId } from '@/types/archive';

export type MoodPresetId = MoodTagId;

export const MOOD_BIT_MAP: Record<MoodPresetId, number> = {
  godplay: 1 << 0,
  scream: 1 << 1,
  voice: 1 << 2,
  sing: 1 << 3,
  pon: 1 << 4,
  cute: 1 << 5,
};

export function encodeMoodBitmask(moods: readonly string[]): number {
  let mask = 0;
  for (const m of moods) {
    const bit = MOOD_BIT_MAP[m as MoodPresetId];
    if (bit) mask |= bit;
  }
  return mask;
}

export function matchesMoodBitmask(
  presetId: MoodPresetId,
  moodMask: number
): boolean {
  const bit = MOOD_BIT_MAP[presetId];
  return Boolean(bit && (moodMask & bit) !== 0);
}

export type MoodPreset = {
  id: MoodPresetId;
  emoji: string;
  label: string;
  shortLabel: string;
  description: string;
  keywords: string[];
  includePatterns: RegExp[];
  excludePatterns?: RegExp[];
  highlightPatterns: RegExp[];
};

export const MOOD_PRESETS: MoodPreset[] = [
  {
    id: 'godplay',
    emoji: '🏆',
    label: '神プレイ・クリア',
    shortLabel: '神プレイ',
    description: 'ボス撃破・クリア・奇跡のファインプレー集',
    keywords: [
      '神プレイ',
      '神回避',
      'ファインプレー',
      'クリア',
      '撃破',
      '勝利',
      '奇跡',
      'ドン勝',
    ],
    includePatterns: [
      /神(?:プレイ|プレー|回避|復帰|セーブ|エイム|引き|運|ムーブ|タイミング|技|反応|対応)/,
      /ファインプレー/,
      /ジーニアスなナイスキル|ナイス(?:復帰|リカバリー|回避|反射神経|生還|セーブ|なヘッショキル|プレイ|プレー|判断|ガード)/,
      /クリア/,
      /撃破|討伐|ドン勝|大勝利|戦勝利|に勝利|勝利(?:！|!|🎉|でパワームーン|してパワームーン|する|した|$|[\s　])/,
      /形勢逆転|大逆転|逆転勝利|逆転クリア|踏破|完遂/,
      /奇跡(?:的|のクリア|の完遂|が起|起き)/,
    ],
    excludePatterns: [
      /クリア(?:後|したら|するまで|の平均|済み|を目指|までの(?:時間|タイム)|に(?:かなり)?近づ|できず|できない|無理)/,
      /クリアしたが.*失敗/,
      /恋愛は奇跡|会話が成り立つ奇跡|心が通じ合う奇跡/,
    ],
    highlightPatterns: [
      /神(?:プレイ|プレー|回避|復帰|セーブ|エイム|引き|運|ムーブ|タイミング|技|反応|対応)/g,
      /ファインプレー/g,
      /ジーニアスなナイスキル|ナイス(?:復帰|リカバリー|回避|反射神経|生還|セーブ|なヘッショキル|プレイ|プレー|判断|ガード)/g,
      /完全クリア|一発クリア|初見クリア|逆転クリア|コースクリア|クリア達成|クリア/g,
      /撃破|討伐|ドン勝|大勝利|勝利/g,
      /形勢逆転|大逆転|踏破|完遂|奇跡(?:的|のクリア|の完遂)?/g,
    ],
  },
  {
    id: 'scream',
    emoji: '😱',
    label: '悲鳴・絶叫',
    shortLabel: '悲鳴・絶叫',
    description: 'ホラーや予想外のハプニングでの全力リアクション',
    keywords: ['悲鳴', '絶叫', '叫ぶ', 'ぎゃー', 'ビビる', 'ホラー'],
    includePatterns: [
      /悲鳴|絶叫|大絶叫|発狂/,
      /叫ぶ|叫び|叫んだ|と叫|叫ば/,
      /[うあふほく]?ぎゃ[ー〜ぁあッっ!！]+|ぎゃぎゃ|ギャ[ー〜ァアッ!！]+/,
      /(?:ビビ|びび)(?:り|る|っ|散らか)/,
      /驚いて(?:落下|変な声|叫)|(?:びっくり|ビックリ)して(?:心臓|変な声|叫|咳)/,
      /ホラゲ|ホラー(?:要素|展開|体験)|大量発生ホラー|サプライズホラー/,
      /怖(?:くてパニック|がって落下|っ！|いっ！)/,
    ],
    excludePatterns: [
      /ビビアン|ギャップ|ギャグ|好きな映画|テレサのホラーハウス|まんじゅう怖い/,
    ],
    highlightPatterns: [
      /大絶叫|絶叫|悲鳴|発狂/g,
      /叫ぶ|叫び|叫んだ|叫ば/g,
      /[うあふほく]?ぎゃ[ー〜ぁあッっ!！]+|ぎゃぎゃ|ギャ[ー〜ァアッ!！]+/g,
      /(?:ビビ|びび)(?:り散らか|り|る|っ)/g,
      /驚いて|びっくり|ビックリ|ホラゲ|ホラー|怖っ！|怖いっ！|怖くて|怖がって/g,
    ],
  },
  {
    id: 'voice',
    emoji: '🎭',
    label: 'モノマネ・声芸',
    shortLabel: 'モノマネ',
    description: 'モノマネ・声真似・囁き・イケボ／カワボ名場面',
    keywords: ['モノマネ', '声真似', 'イケボ', 'カワボ', '囁き', 'ASMR'],
    includePatterns: [
      /モノマネ|ものまね|物真似|声真似/,
      /イケボ|カワボ|かわぼ|低音ボイス|癒しボイス|ツンデレボイス|ささやきボイス|囁き|ささやき/,
      /ASMR/i,
    ],
    excludePatterns: [/ASMR配信は.*話|ASMRの話/],
    highlightPatterns: [
      /モノマネ|ものまね|物真似|声真似/g,
      /イケボ|カワボ|かわぼ|低音ボイス|癒しボイス|ツンデレボイス|ささやきボイス|囁き|ささやき/g,
      /ASMR/gi,
    ],
  },
  {
    id: 'sing',
    emoji: '🎤',
    label: 'プチ歌・歌枠',
    shortLabel: 'プチ歌',
    description: '歌枠だけでなくゲーム中のアカペラ・鼻歌・熱唱まで網羅',
    keywords: ['歌枠', '歌唱', '替え歌', '鼻歌', '熱唱', 'アカペラ', 'ハモリ'],
    includePatterns: [
      /歌枠|歌唱|替え歌|鼻歌|お歌|熱唱|アカペラ|カラオケ|ハモリ|ハモる|ハモり|弾き語り|即興ソング|回復ソング|歌声|ミニ歌/,
      /(?:を|の)歌(?:う|って|い|！|!|$|[\s　])/,
      /の歌/,
      /\d+曲目[『「]/,
    ],
    excludePatterns: [
      /歌みたのお知らせ|歌みたは.*おかげ|歌枠リレーで.*未遂|歌枠で歌いたかったけど|演歌だと判明|歌詞(?:です|$)|歌えない|歌ったら引退|短歌|団歌|どの歌が1番好き/,
    ],
    highlightPatterns: [
      /ミニ歌枠|歌枠|歌唱|替え歌|鼻歌|お歌|熱唱|アカペラ|カラオケ|ハモリ|ハモる|ハモり|弾き語り|即興ソング|回復ソング|歌声/g,
      /歌う|歌って|歌い|の歌|\d+曲目/g,
    ],
  },
  {
    id: 'pon',
    emoji: '🤦',
    label: 'PON・フラグ回収',
    shortLabel: 'PON・フラグ',
    description: 'ミュート芸・フラグ即回収・うっかりやらかし名場面',
    keywords: [
      'PON',
      'ポンコツ',
      'ミュート芸',
      'フラグ回収',
      'やらかし',
      '誤字',
      'ミス',
      '事故',
    ],
    includePatterns: [
      /(?:^|[^a-zA-Z])PON(?=$|[^a-zA-Z])/i,
      /ポンコツ|ポンニコ|ぽんこつ/,
      /ミュート芸|ミュートに気づかな|ミュート中/,
      /フラグ|伏線回収/,
      /やらかし|やらかす|やらかした|誤字/,
      /(?:技選択|操作|交代|メモ|調整|タイミング|逃げ|落下|お薬飲み|見失う|痛恨の|うっかり|不発になる)ミス|ミス(?:った|る|らな|をする|する|！|!|$|[\s　])|ノーミス.*失敗/,
      /(?:大事なとこで|めっちゃ|盛大に|ベロ|と)噛(?:む|んだ|み噛み|んで)|噛み噛み/,
      /(?:交通|転落|爆発|横転|衝突|大暴れ)事故|事故(?:って|りながら|で|？|（事故）)/,
    ],
    excludePatterns: [
      /Pierpont|ミスド|ミステリー|マダミス|マダムスミス|ミステール|カコンデポン|フルーツポンチ|ぽんぽこりーふ|:_ぽんぽん:|「助かる」というネットスラング|噛み締め|噛み合わ|に噛まれた|を噛む|噛みたい欲|奥歯で噛め|最高27PON|PONが偶々出てる|過去のミスを振り返りつつ/i,
    ],
    highlightPatterns: [
      /開幕PON|新年初PON|PONコツ|PON|ポンコツ|ポンニコ|ぽんこつ/gi,
      /ミュート芸|ミュート中|ミュート/g,
      /フラグ回収|伏線回収|フラグ/g,
      /やらかし|やらかす|やらかした|誤字/g,
      /(?:技選択|操作|交代|メモ|調整|タイミング|逃げ|落下|お薬飲み|見失う|痛恨の|うっかり)ミス|ミスった|ミスる|ミス/g,
      /噛み噛み|噛んだ|噛む|噛んで/g,
      /(?:交通|転落|爆発|横転|衝突|大暴れ)事故|事故/g,
    ],
  },
  {
    id: 'cute',
    emoji: '💖',
    label: 'かわいい・癒し',
    shortLabel: 'かわいい',
    description: '癒し・照れ・てぇてぇシーンまとめ',
    keywords: ['かわいい', '可愛い', '癒し', '照れ', 'ツンデレ'],
    includePatterns: [
      /かわいい|可愛い|かわよ|てぇてぇ|癒し|癒して|照れる|照れ(?:顔|る|て|隠し)|ツンデレ|デレデレ|クーデレ|ヤンデレ|デレる|デレた/,
    ],
    excludePatterns: [
      /シンデレラ|マスデレラ|可愛い子をイジワル|可愛い物とアホな顔が好き/,
    ],
    highlightPatterns: [
      /かわいい|可愛い|かわよ|てぇてぇ|癒して|癒し|照れる|照れ顔|照れて|照れ隠し|ツンデレ|デレデレ|クーデレ|ヤンデレ|デレる|デレた/g,
    ],
  },
];

const MOOD_PRESET_MAP = new Map<MoodPresetId, MoodPreset>(
  MOOD_PRESETS.map((p) => [p.id, p])
);

export function getMoodPresetById(id: MoodPresetId | null | undefined): MoodPreset | null {
  if (!id) return null;
  return MOOD_PRESET_MAP.get(id) ?? null;
}

export function matchesMoodPreset(
  presetId: MoodPresetId,
  rawLabel: string,
  aiMoodMask?: number
): boolean {
  // AI文脈分類済み（0 = 該当なし判定済みを含む）の場合はAI判定をそのまま信頼する
  if (typeof aiMoodMask === 'number' && Number.isFinite(aiMoodMask)) {
    return matchesMoodBitmask(presetId, aiMoodMask);
  }
  const preset = MOOD_PRESET_MAP.get(presetId);
  if (!preset || !rawLabel) return false;
  const normalized = rawLabel.normalize('NFKC');
  if (preset.excludePatterns?.some((re) => re.test(normalized))) {
    return false;
  }
  return preset.includePatterns.some((re) => re.test(normalized));
}

export function getMoodHighlightSegments(
  label: string,
  preset: MoodPreset
): HighlightSegment[] {
  if (!label) return [{ text: '', highlighted: false }];

  // 元文字列の1コードポイントごとに NFKC 化して位置対応を取る
  const chars = Array.from(label);
  let normLabel = '';
  const normToOrigStart: number[] = [];
  const normToOrigEnd: number[] = [];

  for (let i = 0; i < chars.length; i += 1) {
    const piece = chars[i].normalize('NFKC');
    for (let j = 0; j < piece.length; j += 1) {
      normToOrigStart.push(i);
      normToOrigEnd.push(i + 1);
    }
    normLabel += piece;
  }

  if (!normLabel) return [{ text: label, highlighted: false }];

  const ranges: Array<[number, number]> = [];
  for (const baseRe of preset.highlightPatterns) {
    const flags = baseRe.flags.includes('g') ? baseRe.flags : `${baseRe.flags}g`;
    const re = new RegExp(baseRe.source, flags);
    let m: RegExpExecArray | null;
    while ((m = re.exec(normLabel)) !== null) {
      if (!m[0]) {
        re.lastIndex += 1;
        continue;
      }
      const normStart = m.index;
      const normEnd = normStart + m[0].length - 1;
      const origStart = normToOrigStart[normStart];
      const origEnd = normToOrigEnd[normEnd];
      if (origStart !== undefined && origEnd !== undefined && origEnd > origStart) {
        ranges.push([origStart, origEnd]);
      }
    }
  }

  if (ranges.length === 0) return [{ text: label, highlighted: false }];

  ranges.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const merged: Array<[number, number]> = [];
  for (const [start, end] of ranges) {
    if (merged.length > 0 && start <= merged[merged.length - 1][1]) {
      merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], end);
    } else {
      merged.push([start, end]);
    }
  }

  const segments: HighlightSegment[] = [];
  let cursor = 0;
  for (const [start, end] of merged) {
    if (start > cursor) {
      segments.push({ text: chars.slice(cursor, start).join(''), highlighted: false });
    }
    segments.push({ text: chars.slice(start, end).join(''), highlighted: true });
    cursor = end;
  }
  if (cursor < chars.length) {
    segments.push({ text: chars.slice(cursor).join(''), highlighted: false });
  }
  return segments;
}
