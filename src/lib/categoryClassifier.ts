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

function matchWithCompiledRules(
  text: string,
  rules: CompiledKeywordRule[]
): string | null {
  const normalizedText = text.normalize('NFKC').trim();
  if (!normalizedText) return null;
  const lowerText = normalizedText.toLowerCase();

  for (const rule of rules) {
    if (
      normalizedText.includes(rule.keywordNorm) ||
      lowerText.includes(rule.keywordLower)
    ) {
      return rule.category;
    }
  }
  return null;
}

export function createCategoryClassifier(options: {
  categories?: string[];
  manualAssignments?: Record<string, string>;
  categoryKeywords?: Record<string, string[]>;
}): CompiledCategoryMatcher {
  const availableCats = new Set(
    (options.categories && options.categories.length > 0
      ? options.categories
      : DEFAULT_CATEGORIES
    ).map(normalizeLegacyCategoryName)
  );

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

  return (videoId: string, rawTitle: string): string => {
    const cleanId = videoId.trim();
    const manualCat = manualMap.get(cleanId);
    if (manualCat && (availableCats.size === 0 || availableCats.has(manualCat))) {
      return manualCat;
    }

    const title = (rawTitle || '').trim();
    if (!title) return '☕ 雑談';

    // 1. 【...】内のテキストを優先照合（「電撃ニコ」タグは除外）
    const bracketMatches = title.match(/【([^】]+)】/g);
    if (bracketMatches) {
      const bracketText = bracketMatches
        .map((m) => m.slice(1, -1))
        .filter((inner) => !inner.includes('電撃ニコ'))
        .join(' ');
      if (bracketText) {
        const fromBracket = matchWithCompiledRules(bracketText, rules);
        if (fromBracket) return fromBracket;
      }
    }

    // 2. タイトル全体で照合（長いキーワード優先）
    const fromTitle = matchWithCompiledRules(title, rules);
    if (fromTitle) return fromTitle;

    if (
      title.startsWith('雑談') ||
      title.includes('歌枠のお礼') ||
      title.includes('振り返り')
    ) {
      return '☕ 雑談';
    }

    return '☕ 雑談';
  };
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
