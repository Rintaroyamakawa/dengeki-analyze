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
    'ポケモン赤',
    'ポケモン緑',
  ],
  '⚡ ポケモンBW': [
    'ポケモンBW',
    'BW',
    'ホワイト',
    'ブラック',
    'ポケモン',
    'ポケットモンスター',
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

export function matchCustomCategoryKeywords(
  text: string,
  categoryKeywords?: Record<string, string[]>,
  allowedCategories?: Set<string>
): string | null {
  if (!text || !categoryKeywords) return null;
  const lowerText = text.toLowerCase();

  for (const [rawCat, rawKeywords] of Object.entries(categoryKeywords)) {
    const cat = normalizeLegacyCategoryName(rawCat);
    if (allowedCategories && allowedCategories.size > 0 && !allowedCategories.has(cat)) {
      continue;
    }
    const keywords = Array.isArray(rawKeywords) ? rawKeywords : [];
    for (const kw of keywords) {
      const cleanKw = (kw || '').trim();
      if (!cleanKw) continue;
      if (text.includes(cleanKw) || lowerText.includes(cleanKw.toLowerCase())) {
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
  if (!text) return null;

  // 0. 管理画面で設定されたカスタムキーワードを最優先で照合
  const customMatched = matchCustomCategoryKeywords(text, categoryKeywords, allowedCategories);
  if (customMatched) {
    return customMatched;
  }

  // 先に特定シリーズ・特定作品を判定（一般的な「ポケモン」より優先）
  if (
    text.includes('ポケモン赤緑') ||
    text.includes('赤緑') ||
    text.includes('ポケットモンスター 赤') ||
    text.includes('ポケットモンスター 緑') ||
    text.includes('ポケモン赤') ||
    text.includes('ポケモン緑')
  ) {
    return '🔴 ポケモン赤緑';
  }

  if (
    text.includes('ポケモンBW') ||
    text.includes('BW') ||
    text.includes('ホワイト') ||
    text.includes('ブラック') ||
    text.includes('ポケモン') ||
    text.includes('ポケットモンスター')
  ) {
    return '⚡ ポケモンBW';
  }

  if (text.includes('フューリーワールド')) {
    return '🐈 スーパーマリオ フューリーワールド';
  }

  if (text.includes('3Dワールド') || text.includes('３Ｄワールド')) {
    return '💫 スーパーマリオ 3Dワールド';
  }

  if (text.includes('マリオ64') || text.includes('スーパーマリオ64')) {
    return '🍄 スーパーマリオ64';
  }

  if (text.includes('サンシャイン')) {
    return '☀️ スーパーマリオサンシャイン';
  }

  if (text.includes('ギャラクシー２') || text.includes('ギャラクシー2')) {
    return '✨ スーパーマリオギャラクシー２';
  }

  if (text.includes('ギャラクシー')) {
    return '🌟 マリオギャラクシー';
  }

  if (text.includes('ペーパーマリオ')) {
    return '📜 ペーパーマリオRPG';
  }

  if (text.includes('マリオRPG')) {
    return '⭐ スーパーマリオRPG';
  }

  if (text.includes('リズム天国') || text.includes('ミラクルスターズ')) {
    return '🥁 リズム天国 ミラクルスターズ';
  }

  if (
    text.includes('ティアキン') ||
    text.includes('TotK') ||
    text.includes('ティアーズ オブ ザ キングダム') ||
    text.includes('ティアーズオブザキングダム')
  ) {
    return '🏹 ティアーズ オブ ザ キングダム';
  }

  if (
    text.includes('ブレワイ') ||
    text.includes('BotW') ||
    text.includes('ブレス オブ ザ ワイルド') ||
    text.includes('ブレスオブザワイルド')
  ) {
    return '🗡️ ブレスオブザワイルド';
  }

  if (text.includes('時のオカリナ') || text.includes('時オカ')) {
    return '🛡️ 時のオカリナ';
  }

  if (text.includes('漢字でGO')) {
    return '✏️ 漢字でGO！';
  }

  if (text.includes('同時視聴') || text.includes('ウォッチパーティ')) {
    return '🎬 同時視聴';
  }

  if (text.includes('歌枠') || text.includes('歌ってみた') || text.includes('カラオケ')) {
    return '🎤 歌枠';
  }

  if (text.includes('耐久')) {
    return '⏳ 耐久配信';
  }

  if (
    text.includes('記念') ||
    text.includes('万人') ||
    text.includes('周年') ||
    text.includes('初配信')
  ) {
    return '🎉 記念配信';
  }

  if (text.includes('ASMR')) {
    return '🎧 ASMR';
  }

  if (
    text.includes('コラボ') ||
    text.includes('ゲスト') ||
    text.includes('対談') ||
    text.includes('Phasmophobia')
  ) {
    return '🤝 コラボ';
  }

  if (text.includes('雑談') || text.includes('振り返り')) {
    return '☕ 雑談';
  }

  return null;
}

export function inferCategoryFromTitle(
  title: string,
  categoryKeywords?: Record<string, string[]>,
  allowedCategories?: Set<string>
): string {
  const trimmed = (title || '').trim();
  if (!trimmed) return '☕ 雑談';

  const bracketMatches = trimmed.match(/【([^】]+)】/g);
  if (bracketMatches) {
    const bracketText = bracketMatches
      .map((m) => m.slice(1, -1))
      .filter((inner) => !inner.includes('電撃ニコ'))
      .join(' ');

    if (bracketText) {
      const catFromBracket = matchCategoryFromText(
        bracketText,
        categoryKeywords,
        allowedCategories
      );
      if (catFromBracket) return catFromBracket;
    }
  }

  // カスタムキーワードに一致するものは「雑談」判定より前に拾う
  const customFirst = matchCustomCategoryKeywords(trimmed, categoryKeywords, allowedCategories);
  if (customFirst) return customFirst;

  if (
    trimmed.startsWith('雑談') ||
    trimmed.includes('歌枠のお礼') ||
    trimmed.includes('振り返り')
  ) {
    return '☕ 雑談';
  }

  const catFromTitle = matchCategoryFromText(trimmed, categoryKeywords, allowedCategories);
  if (catFromTitle) return catFromTitle;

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

  // 2. すでにJSON等に保存されているカテゴリが有効なら尊重
  if (options.existingCategory) {
    const normalizedExisting = normalizeLegacyCategoryName(options.existingCategory);
    if (availableCats.size === 0 || availableCats.has(normalizedExisting)) {
      return normalizedExisting;
    }
  }

  // 3. タイトルとキーワードから自動分類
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