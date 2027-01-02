export const SEARCH_VARIANTS: Array<[string, string]> = [
  ['囁き', 'ささやき'],
  ['囁く', 'ささやく'],
  ['可愛い', 'かわいい'],
  ['可愛', 'かわい'],
  ['物真似', 'ものまね'],
  ['台詞', 'せりふ'],
  ['涙', 'なみだ'],
  ['怖い', 'こわい'],
  ['怖', 'こわ'],
  ['驚き', 'おどろき'],
  ['驚く', 'おどろく'],
  ['記念', 'きねん'],
  ['歌枠', 'うたわく'],
  ['歌う', 'うたう'],
  ['歌', 'うた'],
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
  ['PON', 'ぽん'],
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
  if (!q || !label) return [{ text: label, highlighted: false }];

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

  const normalizedTerms = Array.from(
    new Set(
      Array.from(terms)
        .map((t) => t.normalize('NFKC').toLowerCase())
        .filter((t) => t.length > 0)
    )
  ).sort((a, b) => b.length - a.length);

  if (normalizedTerms.length === 0) {
    return [{ text: label, highlighted: false }];
  }

  // 元文字列の1コードポイントごとに NFKC+小文字化 してインデックス対応表を作ることで、
  // 全角英数（ＰＯＫＥＭＯＮ等）や合字でも元の表記を崩さずにハイライトできる
  const chars = Array.from(label);
  let normLabel = '';
  const normToOrigStart: number[] = [];
  const normToOrigEnd: number[] = [];

  for (let i = 0; i < chars.length; i += 1) {
    const piece = chars[i].normalize('NFKC').toLowerCase();
    for (let j = 0; j < piece.length; j += 1) {
      normToOrigStart.push(i);
      normToOrigEnd.push(i + 1);
    }
    normLabel += piece;
  }

  if (!normLabel) {
    return [{ text: label, highlighted: false }];
  }

  const regex = new RegExp(normalizedTerms.map(escapeRegExp).join('|'), 'g');
  const ranges: Array<[number, number]> = [];
  let match: RegExpExecArray | null;

  while ((match = regex.exec(normLabel)) !== null) {
    if (!match[0]) {
      regex.lastIndex += 1;
      continue;
    }
    const normStart = match.index;
    const normEnd = normStart + match[0].length - 1;
    const origStart = normToOrigStart[normStart];
    const origEnd = normToOrigEnd[normEnd];
    if (origStart !== undefined && origEnd !== undefined && origEnd > origStart) {
      if (ranges.length > 0 && origStart <= ranges[ranges.length - 1][1]) {
        ranges[ranges.length - 1][1] = Math.max(ranges[ranges.length - 1][1], origEnd);
      } else {
        ranges.push([origStart, origEnd]);
      }
    }
  }

  if (ranges.length === 0) {
    return [{ text: label, highlighted: false }];
  }

  const segments: HighlightSegment[] = [];
  let cursor = 0;
  for (const [start, end] of ranges) {
    if (start > cursor) {
      segments.push({
        text: chars.slice(cursor, start).join(''),
        highlighted: false,
      });
    }
    segments.push({
      text: chars.slice(start, end).join(''),
      highlighted: true,
    });
    cursor = end;
  }
  if (cursor < chars.length) {
    segments.push({
      text: chars.slice(cursor).join(''),
      highlighted: false,
    });
  }

  return segments;
}
