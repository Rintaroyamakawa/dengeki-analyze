import {
  escapeRegExp,
  normalizeSearchText,
  toHiraganaNormalized,
  type HighlightSegment,
} from '@/lib/search';

export type MoodPresetId =
  | 'godplay'
  | 'scream'
  | 'voice'
  | 'sing'
  | 'pon'
  | 'cute';

export type MoodPreset = {
  id: MoodPresetId;
  emoji: string;
  label: string;
  shortLabel: string;
  description: string;
  keywords: string[];
};

export const MOOD_PRESETS: MoodPreset[] = [
  {
    id: 'godplay',
    emoji: '🏆',
    label: '神プレイ・クリア',
    shortLabel: '神プレイ',
    description: 'ボス撃破・クリア・奇跡のファインプレー集',
    keywords: ['クリア', '討伐', '撃破', '神', '奇跡', 'ドン勝', '勝利', '感動', '泣', '涙'],
  },
  {
    id: 'scream',
    emoji: '😱',
    label: '悲鳴・絶叫',
    shortLabel: '悲鳴・絶叫',
    description: 'ホラーや予想外のハプニングでの全力リアクション',
    keywords: ['悲鳴', '絶叫', '叫', 'ぎゃ', 'びび', '驚', 'びっくり', 'ホラー', '怖'],
  },
  {
    id: 'voice',
    emoji: '🎭',
    label: 'モノマネ・声芸',
    shortLabel: 'モノマネ',
    description: 'モノマネ・声真似・囁き・イケボ／カワボ名場面',
    keywords: ['モノマネ', 'ものまね', '物真似', '声真似', 'イケボ', 'カワボ', '囁', 'ささやき', 'ASMR'],
  },
  {
    id: 'sing',
    emoji: '🎤',
    label: 'プチ歌・歌枠',
    shortLabel: 'プチ歌',
    description: '歌枠だけでなくゲーム中のアカペラ・鼻歌・熱唱まで網羅',
    keywords: ['歌', 'アカペラ', '熱唱', 'サビ', 'カラオケ', 'ハモ'],
  },
  {
    id: 'pon',
    emoji: '🤦',
    label: 'PON・フラグ回収',
    shortLabel: 'PON・フラグ',
    description: 'ミュート芸・フラグ即回収・うっかりやらかし名場面',
    keywords: ['PON', 'ポン', 'ミュート', 'フラグ', '回収', 'やらか', '誤字', '噛', '事故', 'ミス'],
  },
  {
    id: 'cute',
    emoji: '💖',
    label: 'かわいい・癒し',
    shortLabel: 'かわいい',
    description: '癒し・照れ・てぇてぇシーンまとめ',
    keywords: ['かわいい', '可愛い', 'かわよ', 'てぇてぇ', '癒し', '照れ', 'デレ'],
  },
];

const MOOD_PRESET_MAP = new Map<MoodPresetId, MoodPreset>(
  MOOD_PRESETS.map((p) => [p.id, p])
);

const COMPILED_MOOD_KEYWORDS = new Map<
  MoodPresetId,
  Array<{ hira: string; norm: string }>
>(
  MOOD_PRESETS.map((preset) => [
    preset.id,
    preset.keywords.map((kw) => ({
      hira: toHiraganaNormalized(kw),
      norm: normalizeSearchText(kw),
    })),
  ])
);

export function getMoodPresetById(id: MoodPresetId | null | undefined): MoodPreset | null {
  if (!id) return null;
  return MOOD_PRESET_MAP.get(id) ?? null;
}

export function matchesMoodPreset(
  presetId: MoodPresetId,
  hiraLabel: string,
  normLabel: string
): boolean {
  const kws = COMPILED_MOOD_KEYWORDS.get(presetId);
  if (!kws || kws.length === 0) return false;
  return kws.some(
    (k) => hiraLabel.includes(k.hira) || normLabel.includes(k.norm)
  );
}

export function getMoodHighlightSegments(
  label: string,
  preset: MoodPreset
): HighlightSegment[] {
  if (!label) return [{ text: '', highlighted: false }];
  const terms = Array.from(new Set(preset.keywords.map((k) => k.normalize('NFKC'))))
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  if (terms.length === 0) return [{ text: label, highlighted: false }];

  const regex = new RegExp(`(${terms.map(escapeRegExp).join('|')})`, 'gi');
  const parts = label.split(regex);
  if (parts.length <= 1) return [{ text: label, highlighted: false }];

  return parts
    .filter((p) => p.length > 0)
    .map((part, idx) => ({
      text: part,
      highlighted: idx % 2 === 1,
    }));
}
