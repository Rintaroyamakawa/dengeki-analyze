/**
 * カテゴリ名などの先頭にある装飾用絵文字（複数絵文字・絵文字シーケンス含む）と本文を分離する。
 * コンテンポラリ（ミニマル）モード時に `.nico-emoji` を CSS で一括非表示にするために使用。
 */
const LEADING_EMOJI_RE =
  /^((?:[\p{Extended_Pictographic}\uFE0F\u200D\u20E3]|[\u{1F1E6}-\u{1F1FF}])+)\s*/u;

export function splitLeadingEmoji(text: string): {
  emoji: string;
  label: string;
} {
  const match = LEADING_EMOJI_RE.exec(text);
  if (!match) {
    return { emoji: '', label: text };
  }
  const rest = text.slice(match[0].length);
  if (!rest) {
    return { emoji: '', label: text };
  }
  return { emoji: match[1], label: rest };
}
