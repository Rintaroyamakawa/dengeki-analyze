import fs from 'fs';
import path from 'path';
import ArchiveExplorer, { type ArchiveItem } from '../components/ArchiveExplorer';
import { resolveCategoryForVideo } from '@/lib/categoryClassifier';
import { loadServerCategoryConfigSafe } from '@/lib/categoryClassifier.server';

const DATA_DIR = path.join(process.cwd(), 'public', 'data');

function loadInitialArchives(): ArchiveItem[] {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      return [];
    }

    const serverConfig = loadServerCategoryConfigSafe();
    const files = fs.readdirSync(DATA_DIR).filter((file) => file.endsWith('.json'));

    const list: ArchiveItem[] = files.map((file) => {
      const filePath = path.join(DATA_DIR, file);
      const videoId = file.replace(/\.json$/, '');

      let title = videoId;
      let publishedAt: string | null = null;
      let collectedAt: string | null = null;
      let timestampCount = 0;
      let existingCategory: string | null = null;

      try {
        const content = fs.readFileSync(filePath, 'utf-8');
        const json = JSON.parse(content);
        if (typeof json.title === 'string' && json.title.trim()) {
          title = json.title;
        }
        if (typeof json.publishedAt === 'string' && json.publishedAt.trim()) {
          publishedAt = json.publishedAt;
        }
        if (typeof json.collectedAt === 'string' && json.collectedAt.trim()) {
          collectedAt = json.collectedAt;
        }
        if (Array.isArray(json.timestamps)) {
          timestampCount = json.timestamps.length;
        }
        if (typeof json.category === 'string' && json.category.trim()) {
          existingCategory = json.category;
        }
      } catch {
        // 個別JSONの読み込みエラー時はフォールバック値を使用
      }

      const fallbackDate = publishedAt || collectedAt || '1970-01-01T00:00:00.000Z';
      const resolvedCategory = resolveCategoryForVideo({
        videoId,
        title,
        existingCategory,
        manualAssignments: serverConfig.manualAssignments,
        categories: serverConfig.categories,
        categoryKeywords: serverConfig.categoryKeywords,
      });

      return {
        videoId,
        title,
        publishedAt,
        updatedAt: fallbackDate,
        collectedAt: collectedAt || fallbackDate,
        timestampCount,
        category: resolvedCategory,
      };
    });

    list.sort((a, b) => {
      const timeA = new Date(a.publishedAt || a.collectedAt || a.updatedAt || 0).getTime();
      const timeB = new Date(b.publishedAt || b.collectedAt || b.updatedAt || 0).getTime();
      return (Number.isFinite(timeB) ? timeB : 0) - (Number.isFinite(timeA) ? timeA : 0);
    });

    return list;
  } catch {
    return [];
  }
}

export default function HomePage() {
  const initialArchives = loadInitialArchives();
  return <ArchiveExplorer initialArchives={initialArchives} />;
}