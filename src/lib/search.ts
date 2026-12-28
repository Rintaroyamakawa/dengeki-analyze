export const SEARCH_VARIANTS: Array<[string, string]> = [
  ['囁き', 'ささやき'],
  ['囁く', 'ささやく'],
  ['記念', 'きねん'],
  ['歌枠', 'うたわく'],
  ['歌う', 'うたう'],
  ['泣き', 'なき'],
  ['泣く', 'なく'],
  ['笑い', 'わらい'],
  ['笑う', 'わらう'],
  ['怒り', 'いかり'],
  ['怒る', 'おこる'],
  ['悲鳴', 'ひめい'],
  ['絶叫', 'ぜっきょう'],
  ['神回', 'かみかい'],
  ['初見', 'しょけん'],
  ['雑談', 'ざつだん'],
  ['耐久', 'たいきゅう'],
  ['コラボ', 'こらぼ'],
  ['配信', 'はいしん'],
  ['奇跡', 'きせき'],
  ['発狂', 'はっきょう'],
];

export function toHiraganaNormalized(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u30a1-\u30f6]/g, (ch) =>
      String.fromCharCode(ch.charCodeAt(0) - 0x60)
    );
}

const PRECOMPUTED_VARIANTS = SEARCH_VARIANTS.map(([kanji, kana]) => ({
  kanji,
  kana,
  hiraKanji: toHiraganaNormalized(kanji),
  hiraKana: toHiraganaNormalized(kana),
}));

export function normalizeSearchText(text: string): string {
  let normalized = toHiraganaNormalized(text);
  for (const { hiraKanji, hiraKana } of PRECOMPUTED_VARIANTS) {
    if (normalized.includes(hiraKanji)) {
      normalized = normalized.split(hiraKanji).join(hiraKana);
    }
  }
  return normalized;
}

export function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export type CompiledSearchMatcher = {
  rawQuery: string;
  matches: (hiraLabel: string, normLabel: string) => boolean;
};

const VARIANT_KANA_SET = new Set(PRECOMPUTED_VARIANTS.map((v) => v.hiraKana));

export function createSearchMatcher(rawQuery: string): CompiledSearchMatcher | null {
  const q = rawQuery.trim();
  if (!q) return null;

  const hiraQuery = toHiraganaNormalized(q);
  const normQuery = normalizeSearchText(q);

  // 1文字ひらがなのみはノイズ防止のため語頭境界一致、
  // 2文字ひらがなでも SEARCH_VARIANTS に登録済み（「なき」「なく」等）なら漢字展開を含めて部分一致させる
  const isSingleHiraganaOnly = /^[ぁ-んー]$/.test(q);
  const isTwoCharPlainHiragana =
    /^[ぁ-んー]{2}$/.test(q) && !VARIANT_KANA_SET.has(hiraQuery);

  if (isSingleHiraganaOnly || isTwoCharPlainHiragana) {
    const boundaryPattern = new RegExp(
      `(?:^|[\\s\\u3000・、。！？!?,./()（）\\[\\]【】「」『』〜~\\-_:：])${escapeRegExp(hiraQuery)}`
    );
    return {
      rawQuery: q,
      matches: (hiraLabel: string) => boundaryPattern.test(hiraLabel),
    };
  }

  return {
    rawQuery: q,
    matches: (_hiraLabel: string, normLabel: string) => normLabel.includes(normQuery),
  };
}

export type HighlightSegment = {
  text: string;
  highlighted: boolean;
};

function toKatakana(text: string): string {
  return text.replace(/[\u3041-\u3096]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) + 0x60)
  );
}

function toHiragana(text: string): string {
  return text.replace(/[\u30a1-\u30f6]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0x60)
  );
}

export function getHighlightSegments(
  label: string,
  rawQuery: string
): HighlightSegment[] {
  const q = rawQuery.trim();
  if (!q) return [{ text: label, highlighted: false }];

  const nfkcQ = q.normalize('NFKC');
  const terms = new Set<string>([
    q,
    nfkcQ,
    toKatakana(nfkcQ),
    toHiragana(nfkcQ),
  ]);
  const normQ = normalizeSearchText(q);

  for (const { kanji, kana, hiraKanji, hiraKana } of PRECOMPUTED_VARIANTS) {
    if (normQ.includes(hiraKana) || normQ.includes(hiraKanji)) {
      terms.add(kanji);
      terms.add(kana);
      terms.add(toKatakana(kana));
      terms.add(toHiragana(kana));
    }
  }

  const sortedTerms = Array.from(terms)
    .filter((t) => t.length > 0)
    .sort((a, b) => b.length - a.length);

  if (sortedTerms.length === 0) {
    return [{ text: label, highlighted: false }];
  }

  const normalizedTermSet = new Set(
    sortedTerms.map((t) => t.normalize('NFKC').toLowerCase())
  );
  const regex = new RegExp(`(${sortedTerms.map(escapeRegExp).join('|')})`, 'gi');
  const parts = label.split(regex);

  return parts
    .filter((part) => part.length > 0)
    .map((part) => ({
      text: part,
      highlighted: normalizedTermSet.has(part.normalize('NFKC').toLowerCase()),
    }));
}
