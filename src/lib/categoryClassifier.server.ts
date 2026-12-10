import fs from 'fs';
import path from 'path';
import type { CategoryConfigData } from '@/app/api/category-config/route';

export function loadServerCategoryConfigSafe(): Partial<
  CategoryConfigData & { categoryKeywords?: Record<string, string[]> }
> {
  try {
    const cfgPath = path.join(process.cwd(), 'src', 'config', 'category-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
      return {
        categories: Array.isArray(parsed.categories) ? parsed.categories : undefined,
        seriesMap:
          parsed.seriesMap && typeof parsed.seriesMap === 'object'
            ? parsed.seriesMap
            : undefined,
        manualAssignments:
          parsed.manualAssignments && typeof parsed.manualAssignments === 'object'
            ? parsed.manualAssignments
            : undefined,
        categoryKeywords:
          parsed.categoryKeywords && typeof parsed.categoryKeywords === 'object'
            ? parsed.categoryKeywords
            : undefined,
      };
    }
  } catch {
    // 読み込み失敗時はフォールバック
  }
  return {};
}