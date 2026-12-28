import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import type { CategoryConfigData } from '@/types/archive';
import {
  normalizeKeywordsMap,
  normalizeLegacyCategoryName,
} from '@/lib/categoryClassifier';
import { loadServerCategoryConfigSafe } from '@/lib/categoryClassifier.server';
import { rebuildArchiveIndexes } from '@/lib/archives.server';
import { guardLocalOnlyMutation } from '@/lib/localGuard';

export type { CategoryConfigData };

const CONFIG_PATH = path.join(process.cwd(), 'src', 'config', 'category-config.json');

export async function GET() {
  const data = loadServerCategoryConfigSafe();
  return NextResponse.json(data, {
    headers: { 'Cache-Control': 'no-store, max-age=0' },
  });
}

export async function POST(req: Request) {
  const blocked = guardLocalOnlyMutation(req);
  if (blocked) return blocked;

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json(
        { error: 'リクエスト形式が正しくありません。' },
        { status: 400 }
      );
    }
    const current = loadServerCategoryConfigSafe();

    const nextCategories = Array.isArray(body.categories)
      ? Array.from(
          new Set<string>(
            body.categories
              .filter((c: unknown): c is string => typeof c === 'string')
              .map(normalizeLegacyCategoryName)
          )
        )
      : current.categories;

    const nextSeriesMap: Record<string, string> =
      body.seriesMap && typeof body.seriesMap === 'object' && !Array.isArray(body.seriesMap)
        ? Object.fromEntries(
            Object.entries(body.seriesMap as Record<string, unknown>)
              .filter(([, v]) => typeof v === 'string')
              .map(([k, v]) => [normalizeLegacyCategoryName(k), v as string])
          )
        : current.seriesMap;

    const nextManualAssignments: Record<string, string> =
      body.manualAssignments &&
      typeof body.manualAssignments === 'object' &&
      !Array.isArray(body.manualAssignments)
        ? Object.fromEntries(
            Object.entries(body.manualAssignments as Record<string, unknown>)
              .filter(([, v]) => typeof v === 'string')
              .map(([k, v]) => [k.trim(), normalizeLegacyCategoryName(v as string)])
          )
        : current.manualAssignments;

    const nextConfig: CategoryConfigData = {
      categories: nextCategories,
      seriesMap: nextSeriesMap,
      manualAssignments: nextManualAssignments,
      categoryKeywords:
        body.categoryKeywords && typeof body.categoryKeywords === 'object'
          ? normalizeKeywordsMap(body.categoryKeywords)
          : current.categoryKeywords,
    };

    const dir = path.dirname(CONFIG_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(nextConfig, null, 2), 'utf-8');

    // カテゴリ変更を一覧インデックスへ即時反映
    rebuildArchiveIndexes();

    return NextResponse.json({ ok: true, config: nextConfig });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : '保存エラー';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
