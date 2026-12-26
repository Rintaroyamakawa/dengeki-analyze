import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

const CONFIG_PATH = path.join(process.cwd(), 'src', 'config', 'category-config.json');

export type CategoryConfigData = {
  categories: string[];
  seriesMap: Record<string, string>;
  manualAssignments: Record<string, string>;
  categoryKeywords: Record<string, string[]>;
};

const DEFAULT_CONFIG: CategoryConfigData = {
  categories: [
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
    '⬛⬜ポケモンBW2',
    '⛑️スーパーマリオ オデッセイ',
  ],
  seriesMap: {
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
    '⬛⬜ポケモンBW2': 'ポケモンシリーズ',
    '⛑️スーパーマリオ オデッセイ': 'マリオシリーズ',
  },
  manualAssignments: {},
  categoryKeywords: {},
};

function normalizeKeywordsMap(raw: unknown): Record<string, string[]> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<string, string[]> = {};
  for (const [cat, list] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(list)) continue;
    const cleaned = Array.from(
      new Set(
        list
          .filter((v): v is string => typeof v === 'string')
          .map((v) => v.trim())
          .filter(Boolean)
      )
    );
    if (cleaned.length > 0) {
      result[cat] = cleaned;
    }
  }
  return result;
}

function readConfigFromFile(): CategoryConfigData {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const raw = fs.readFileSync(CONFIG_PATH, 'utf-8');
      const parsed = JSON.parse(raw);
      return {
        categories: Array.isArray(parsed.categories)
          ? parsed.categories
          : DEFAULT_CONFIG.categories,
        seriesMap:
          parsed.seriesMap && typeof parsed.seriesMap === 'object'
            ? { ...DEFAULT_CONFIG.seriesMap, ...parsed.seriesMap }
            : DEFAULT_CONFIG.seriesMap,
        manualAssignments:
          parsed.manualAssignments && typeof parsed.manualAssignments === 'object'
            ? parsed.manualAssignments
            : {},
        categoryKeywords: normalizeKeywordsMap(parsed.categoryKeywords),
      };
    }
  } catch (e) {
    console.error('category-config.json 読み込みエラー:', e);
  }
  return DEFAULT_CONFIG;
}

export async function GET() {
  const data = readConfigFromFile();
  return NextResponse.json(data, {
    headers: { 'Cache-Control': 'no-store, max-age=0' },
  });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const current = readConfigFromFile();

    const nextConfig: CategoryConfigData = {
      categories: Array.isArray(body.categories) ? body.categories : current.categories,
      seriesMap:
        body.seriesMap && typeof body.seriesMap === 'object'
          ? body.seriesMap
          : current.seriesMap,
      manualAssignments:
        body.manualAssignments && typeof body.manualAssignments === 'object'
          ? body.manualAssignments
          : current.manualAssignments,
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

    return NextResponse.json({ ok: true, config: nextConfig });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : '保存エラー';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}