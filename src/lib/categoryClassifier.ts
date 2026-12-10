export const DEFAULT_CATEGORIES = [
  '🎤 歌枠',
  '⏳ 耐久配信',
  '🎉 記念配信',
  '🎧 ASMR',
  '🤝 コラボ',
  '☕ 雑談',
  '🎬 同時視聴',
  '🍄 スーパーマリオ64',
  '☀️ スーパーマリオサンシャイン',
  '✨ スーパーマリオギャラクシー２',
  '🌟 マリオギャラクシー',
  '⭐ スーパーマリオRPG',
  '📜 ペーパーマリオRPG',
  '💫 スーパーマリオ 3Dワールド',
  '🐈 スーパーマリオ フューリーワールド',
  '🗡️ ブレスオブザワイルド',
  '🏹 ティアーズ オブ ザ キングダム',
  '🛡️ 時のオカリナ',
  '⚡ ポケモンBW',
  '🔴 ポケモン赤緑',
  '🥁 リズム天国 ミラクルスターズ',
  '✏️ 漢字でGO！',
];

export const DEFAULT_SERIES_MAP: Record<string, string> = {
  '🍄 スーパーマリオ64': 'マリオシリーズ',
  '☀️ スーパーマリオサンシャイン': 'マリオシリーズ',
  '✨ スーパーマリオギャラクシー２': 'マリオシリーズ',
  '🌟 マリオギャラクシー': 'マリオシリーズ',
  '⭐ スーパーマリオRPG': 'マリオシリーズ',
  '📜 ペーパーマリオRPG': 'マリオシリーズ',
  '💫 スーパーマリオ 3Dワールド': 'マリオシリーズ',
  '🐈 スーパーマリオ フューリーワールド': 'マリオシリーズ',
  '🗡️ ブレスオブザワイルド': 'ゼルダの伝説シリーズ',
  '🏹 ティアーズ オブ ザ キングダム': 'ゼルダの伝説シリーズ',
  '🛡️ 時のオカリナ': 'ゼルダの伝説シリーズ',
  '⚡ ポケモンBW': 'ポケモンシリーズ',
  '🔴 ポケモン赤緑': 'ポケモンシリーズ',
  '🎤 歌枠': 'その他',
  '⏳ 耐久配信': 'その他',
  '🎉 記念配信': 'その他',
  '🎧 ASMR': 'その他',
  '🤝 コラボ': 'その他',
  '☕ 雑談': 'その他',
  '🎬 同時視聴': 'その他',
  '🥁 リズム天国 ミラクルスターズ': 'その他',
  '✏️ 漢字でGO！': 'その他',
};

export const DEFAULT_CATEGORY_KEYWORDS: Record<string, string[]> = {
  '🔴 ポケモン赤緑': [
    'ポケモン赤緑',
    '赤緑',
    'ポケットモンスター 赤',
    'ポケットモンスター 緑',
    'ポケットモンスターファイアレッド',
    'ファイアレッド',
    'リーフグリーン',
    'ポケモン赤',
    'ポケモン緑',
  ],
  '⚡ ポケモンBW': [
    'ポケモンBW',
    'BW',
    'ポケモンホワイト',
    'ポケモンブラック',
  ],
  '🐈 スーパーマリオ フューリーワールド': ['フューリーワールド'],
  '💫 スーパーマリオ 3Dワールド': ['3Dワールド', '３Ｄワールド'],
  '🍄 スーパーマリオ64': ['マリオ64', 'スーパーマリオ64'],
  '☀️ スーパーマリオサンシャイン': ['サンシャイン'],
  '✨ スーパーマリオギャラクシー２': ['ギャラクシー２', 'ギャラクシー2'],
  '🌟 マリオギャラクシー': ['ギャラクシー'],
  '📜 ペーパーマリオRPG': ['ペーパーマリオ'],
  '⭐ スーパーマリオRPG': ['マリオRPG'],
  '🥁 リズム天国 ミラクルスターズ': ['リズム天国', 'ミラクルスターズ'],
  '🏹 ティアーズ オブ ザ キングダム': [
    'ティアキン',
    'TotK',
    'ティアーズ オブ ザ キングダム',
    'ティアーズオブザキングダム',
  ],
  '🗡️ ブレスオブザワイルド': [
    'ブレワイ',
    'BotW',
    'ブレス オブ ザ ワイルド',
    'ブレスオブザワイルド',
  ],
  '🛡️ 時のオカリナ': ['時のオカリナ', '時オカ'],
  '✏️ 漢字でGO！': ['漢字でGO'],
  '🎬 同時視聴': ['同時視聴', 'ウォッチパーティ'],
  '🎤 歌枠': ['歌枠', '歌ってみた', 'カラオケ'],
  '⏳ 耐久配信': ['耐久'],
  '🎉 記念配信': ['記念', '万人', '周年', '初配信'],
  '🎧 ASMR': ['ASMR'],
  '🤝 コラボ': ['コラボ', 'ゲスト', '対談', 'Phasmophobia'],
  '☕ 雑談': ['雑談', '振り返り'],
};

export function normalizeLegacyCategoryName(cat: string): string {
  if (cat === '🐈 スーパーマリオ 3Dワールド') {
    return '💫 スーパーマリオ 3Dワールド';
  }
  return cat.trim();
}

// 登録されているキーワード文字列（または大文字小文字同一）がタイトル内に含まれるかを照合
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

  const lowerText = text.toLowerCase();

  for (const [rawCat, rawKeywords] of Object.entries(targetMap)) {
    const cat = normalizeLegacyCategoryName(rawCat);
    if (allowedCategories && allowedCategories.size > 0 && !allowedCategories.has(cat)) {
      continue;
    }
    const keywords = Array.isArray(rawKeywords) ? rawKeywords : [];
    for (const kw of keywords) {
      const exactKw = (kw || '').trim();
      if (!exactKw) continue;
      if (text.includes(exactKw) || lowerText.includes(exactKw.toLowerCase())) {
        return cat;
      }
    }
  }
  return null;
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

  const matched = matchCustomCategoryKeywords(trimmed, categoryKeywords, allowedCategories);
  if (matched) return matched;

  return '☕ 雑談';
}

export function resolveCategoryForVideo(options: {
  videoId: string;
  title: string;
  existingCategory?: string | null;
  manualAssignments?: Record<string, string>;
  categories?: string[];
  categoryKeywords?: Record<string, string[]>;
}): string {
  const cleanId = options.videoId.trim();
  const availableCats = new Set(
    (options.categories && options.categories.length > 0
      ? options.categories
      : DEFAULT_CATEGORIES
    ).map(normalizeLegacyCategoryName)
  );

  // 1. 手動割り当てを最優先
  const manualCat = options.manualAssignments?.[cleanId];
  if (manualCat) {
    const normalized = normalizeLegacyCategoryName(manualCat);
    if (availableCats.size === 0 || availableCats.has(normalized)) {
      return normalized;
    }
  }

  // 2. タイトルと登録キーワードから照合
  const inferred = inferCategoryFromTitle(
    options.title,
    options.categoryKeywords,
    availableCats
  );
  if (availableCats.size === 0 || availableCats.has(inferred)) {
    return inferred;
  }

  return '☕ 雑談';
}