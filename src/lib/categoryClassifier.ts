import rawCategoryConfig from '@/config/category-config.json';
import {
  SERIES_OPTIONS,
  type CategoryConfigData,
} from '@/types/archive';

export { SERIES_OPTIONS };

export const MANUAL_CATEGORY: Record<string, string> = {
  Y6zCtzveayA: '☕ 雑談',
  '3P5GTXoTH_Q': '☕ 雑談',
};

export function normalizeLegacyCategoryName(cat: string): string {
  const trimmed = cat.trim().replace(/\u3000+/g, ' ');
  if (trimmed === '🐈 スーパーマリオ 3Dワールド') {
    return '💫 スーパーマリオ 3Dワールド';
  }
  if (trimmed === '🎞️ 同時視聴') {
    return '🎬 同時視聴';
  }
  return trimmed;
}

export function normalizeKeywordsMap(raw: unknown): Record<string, string[]> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<string, string[]> = {};
  for (const [rawCat, list] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(list)) continue;
    const cat = normalizeLegacyCategoryName(rawCat);
    const cleaned = Array.from(
      new Set(
        list
          .filter((v): v is string => typeof v === 'string')
          .map((v) => v.trim())
          .filter(Boolean)
      )
    );
    if (cleaned.length > 0) {
      result[cat] = Array.from(new Set([...(result[cat] || []), ...cleaned]));
    }
  }
  return result;
}

export const DEFAULT_CATEGORIES: string[] = Array.from(
  new Set(
    (Array.isArray(rawCategoryConfig.categories)
      ? rawCategoryConfig.categories
      : []
    ).map(normalizeLegacyCategoryName)
  )
);

export const DEFAULT_SERIES_MAP: Record<string, string> = Object.fromEntries(
  Object.entries(rawCategoryConfig.seriesMap ?? {}).map(([cat, series]) => [
    normalizeLegacyCategoryName(cat),
    series,
  ])
);

export const DEFAULT_MANUAL_ASSIGNMENTS: Record<string, string> = Object.fromEntries(
  Object.entries(
    (rawCategoryConfig.manualAssignments ?? {}) as Record<string, unknown>
  )
    .filter((entry): entry is [string, string] => typeof entry[1] === 'string')
    .map(([id, cat]) => [id.trim(), normalizeLegacyCategoryName(cat)])
);

export const DEFAULT_CATEGORY_KEYWORDS: Record<string, string[]> =
  normalizeKeywordsMap(rawCategoryConfig.categoryKeywords);

export const DEFAULT_CATEGORY_CONFIG: CategoryConfigData = {
  categories: DEFAULT_CATEGORIES,
  seriesMap: DEFAULT_SERIES_MAP,
  manualAssignments: DEFAULT_MANUAL_ASSIGNMENTS,
  categoryKeywords: DEFAULT_CATEGORY_KEYWORDS,
};

type CompiledKeywordRule = {
  category: string;
  keywordNorm: string;
  keywordLower: string;
};

export type CompiledCategoryMatcher = (
  videoId: string,
  title: string
) => string;

export type CompiledMultiCategoryMatcher = (
  videoId: string,
  title: string
) => string[];

function compileKeywordRules(
  categoryKeywords: Record<string, string[]>,
  allowedCategories?: Set<string>
): CompiledKeywordRule[] {
  const normalizedMap = normalizeKeywordsMap(categoryKeywords);
  const rules: CompiledKeywordRule[] = [];

  for (const [category, keywords] of Object.entries(normalizedMap)) {
    if (allowedCategories && allowedCategories.size > 0 && !allowedCategories.has(category)) {
      continue;
    }
    for (const rawKw of keywords) {
      const keywordNorm = rawKw.normalize('NFKC').trim();
      if (!keywordNorm) continue;
      rules.push({
        category,
        keywordNorm,
        keywordLower: keywordNorm.toLowerCase(),
      });
    }
  }

  // 長いキーワードを優先照合（「ポケモンBW2」が「ポケモンBW」より先にマッチするようにする）
  rules.sort((a, b) => b.keywordNorm.length - a.keywordNorm.length);
  return rules;
}

function matchAllWithCompiledRules(
  text: string,
  rules: CompiledKeywordRule[]
): string[] {
  const normalizedText = text.normalize('NFKC').trim();
  if (!normalizedText) return [];
  // 「歌枠のお礼」（雑談）やコラボ先イベントタグ（#キズナアイ10周年等）による誤分類を除外マスクする
  const lowerText = normalizedText
    .toLowerCase()
    .replace(/歌枠のお礼/g, '     ')
    .replace(/#?キズナアイ\d*周年/g, (m) => ' '.repeat(m.length));

  const consumed = new Array<boolean>(lowerText.length).fill(false);
  const found: string[] = [];

  for (const rule of rules) {
    const kwLen = rule.keywordLower.length;
    if (kwLen === 0) continue;
    let pos = 0;
    while (pos <= lowerText.length - kwLen) {
      const idx = lowerText.indexOf(rule.keywordLower, pos);
      if (idx === -1) break;
      let overlaps = false;
      for (let k = idx; k < idx + kwLen; k += 1) {
        if (consumed[k]) {
          overlaps = true;
          break;
        }
      }
      if (!overlaps) {
        if (!found.includes(rule.category)) {
          found.push(rule.category);
        }
        for (let k = idx; k < idx + kwLen; k += 1) {
          consumed[k] = true;
        }
      }
      pos = idx + 1;
    }
  }

  return found;
}

function matchWithCompiledRules(
  text: string,
  rules: CompiledKeywordRule[]
): string | null {
  return matchAllWithCompiledRules(text, rules)[0] ?? null;
}

export function createMultiCategoryClassifier(options: {
  categories?: string[];
  seriesMap?: Record<string, string>;
  manualAssignments?: Record<string, string>;
  categoryKeywords?: Record<string, string[]>;
}): CompiledMultiCategoryMatcher {
  const availableCats = new Set(
    (options.categories && options.categories.length > 0
      ? options.categories
      : DEFAULT_CATEGORIES
    ).map(normalizeLegacyCategoryName)
  );

  const effectiveSeriesMap: Record<string, string> = {
    ...DEFAULT_SERIES_MAP,
    ...Object.fromEntries(
      Object.entries(options.seriesMap ?? {}).map(([cat, series]) => [
        normalizeLegacyCategoryName(cat),
        series,
      ])
    ),
  };

  const isGameSeriesCategory = (cat: string): boolean => {
    const series = effectiveSeriesMap[cat] ?? 'その他';
    return series !== 'その他';
  };

  const manualMap = new Map<string, string>();
  for (const [id, cat] of Object.entries(MANUAL_CATEGORY)) {
    manualMap.set(id.trim(), normalizeLegacyCategoryName(cat));
  }
  if (options.manualAssignments) {
    for (const [id, cat] of Object.entries(options.manualAssignments)) {
      if (typeof cat === 'string' && cat.trim()) {
        manualMap.set(id.trim(), normalizeLegacyCategoryName(cat));
      }
    }
  }

  const effectiveKeywords =
    options.categoryKeywords && Object.keys(options.categoryKeywords).length > 0
      ? { ...DEFAULT_CATEGORY_KEYWORDS, ...options.categoryKeywords }
      : DEFAULT_CATEGORY_KEYWORDS;

  const rules = compileKeywordRules(effectiveKeywords, availableCats);

  return (videoId: string, rawTitle: string): string[] => {
    const cleanId = videoId.trim();
    const manualCat = manualMap.get(cleanId);
    if (manualCat && (availableCats.size === 0 || availableCats.has(manualCat))) {
      return [manualCat];
    }

    const title = (rawTitle || '').trim();
    if (!title) return ['☕ 雑談'];

    // チャンネル名タグ（【電撃ニコ / ぽけぶい】等）を除去した本文を対象にする
    const cleanedTitle = title.replace(/【[^】]*電撃ニコ[^】]*】/g, ' ').trim();

    // 1. 【...】内のテキストを優先照合
    const bracketMatches = cleanedTitle.match(/【([^】]+)】/g);
    const bracketText = bracketMatches
      ? bracketMatches.map((m) => m.slice(1, -1)).join(' ')
      : '';

    const fromBracket = bracketText
      ? matchAllWithCompiledRules(bracketText, rules)
      : [];
    const fromTitle = matchAllWithCompiledRules(cleanedTitle, rules);

    const combined: string[] = [];
    let hasGameCategory = false;

    const tryPush = (cat: string) => {
      if (combined.includes(cat)) return;
      if (isGameSeriesCategory(cat)) {
        // ゲームタイトル系は1配信につき主タイトル1つのみ（「ブレワイの続編」等による他作品混入を防止）
        if (hasGameCategory) return;
        hasGameCategory = true;
      }
      combined.push(cat);
    };

    for (const cat of fromBracket) tryPush(cat);
    for (const cat of fromTitle) tryPush(cat);

    if (combined.length > 0) {
      return combined;
    }

    if (
      title.startsWith('雑談') ||
      title.includes('歌枠のお礼') ||
      title.includes('振り返り')
    ) {
      return ['☕ 雑談'];
    }

    return ['☕ 雑談'];
  };
}

export function createCategoryClassifier(options: {
  categories?: string[];
  seriesMap?: Record<string, string>;
  manualAssignments?: Record<string, string>;
  categoryKeywords?: Record<string, string[]>;
}): CompiledCategoryMatcher {
  const classifyMulti = createMultiCategoryClassifier(options);
  return (videoId: string, rawTitle: string): string =>
    classifyMulti(videoId, rawTitle)[0] ?? '☕ 雑談';
}

export function matchCustomCategoryKeywords(
  text: string,
  categoryKeywords?: Record<string, string[]>,
  allowedCategories?: Set<string>
): string | null {
  if (!text) return null;
  const targetMap =
    categoryKeywords && Object.keys(categoryKeywords).length > 0
      ? categoryKeywords
      : DEFAULT_CATEGORY_KEYWORDS;
  const rules = compileKeywordRules(targetMap, allowedCategories);
  return matchWithCompiledRules(text, rules);
}

export function matchCategoryFromText(
  text: string,
  categoryKeywords?: Record<string, string[]>,
  allowedCategories?: Set<string>
): string | null {
  return matchCustomCategoryKeywords(text, categoryKeywords, allowedCategories);
}

export function inferCategoryFromTitle(
  title: string,
  categoryKeywords?: Record<string, string[]>,
  allowedCategories?: Set<string>
): string {
  const trimmed = (title || '').trim();
  if (!trimmed) return '☕ 雑談';
  return matchCustomCategoryKeywords(trimmed, categoryKeywords, allowedCategories) ?? '☕ 雑談';
}

export function resolveCategoryForVideo(options: {
  videoId: string;
  title: string;
  existingCategory?: string | null;
  manualAssignments?: Record<string, string>;
  categories?: string[];
  categoryKeywords?: Record<string, string[]>;
}): string {
  const classify = createCategoryClassifier({
    categories: options.categories,
    manualAssignments: options.manualAssignments,
    categoryKeywords: options.categoryKeywords,
  });
  return classify(options.videoId, options.title);
}
