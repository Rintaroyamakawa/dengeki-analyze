import fs from 'fs';
import path from 'path';
import type { CategoryConfigData } from '@/types/archive';
import {
  DEFAULT_CATEGORY_CONFIG,
  normalizeKeywordsMap,
  normalizeLegacyCategoryName,
} from '@/lib/categoryClassifier';

const CONFIG_PATH = path.join(process.cwd(), 'src', 'config', 'category-config.json');

export function loadServerCategoryConfigSafe(): CategoryConfigData {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'));
      const categories = Array.isArray(parsed.categories)
        ? Array.from(
            new Set<string>(
              parsed.categories
                .filter((c: unknown): c is string => typeof c === 'string')
                .map(normalizeLegacyCategoryName)
            )
          )
        : DEFAULT_CATEGORY_CONFIG.categories;

      const seriesMap: Record<string, string> = {
        ...DEFAULT_CATEGORY_CONFIG.seriesMap,
      };
      if (parsed.seriesMap && typeof parsed.seriesMap === 'object') {
        for (const [k, v] of Object.entries(parsed.seriesMap as Record<string, unknown>)) {
          if (typeof v === 'string') {
            seriesMap[normalizeLegacyCategoryName(k)] = v;
          }
        }
      }

      const manualAssignments: Record<string, string> = {};
      if (parsed.manualAssignments && typeof parsed.manualAssignments === 'object') {
        for (const [k, v] of Object.entries(
          parsed.manualAssignments as Record<string, unknown>
        )) {
          if (typeof v === 'string') {
            manualAssignments[k.trim()] = normalizeLegacyCategoryName(v);
          }
        }
      }

      const parsedKeywords = normalizeKeywordsMap(parsed.categoryKeywords);
      const categoryKeywords =
        Object.keys(parsedKeywords).length > 0
          ? parsedKeywords
          : DEFAULT_CATEGORY_CONFIG.categoryKeywords;

      return {
        categories,
        seriesMap,
        manualAssignments,
        categoryKeywords,
      };
    }
  } catch (e) {
    console.error('category-config.json 読み込みエラー:', e);
  }
  return DEFAULT_CATEGORY_CONFIG;
}
