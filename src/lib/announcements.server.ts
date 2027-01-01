import fs from 'node:fs';
import path from 'node:path';
import type { AnnouncementCategory, AnnouncementItem } from '@/types/archive';
import { writeJsonAtomicSync } from '@/lib/fsAtomic.server';

export const ANNOUNCEMENTS_CONFIG_PATH = path.join(
  process.cwd(),
  'src',
  'config',
  'announcements.json'
);

const VALID_CATEGORIES = new Set<AnnouncementCategory>([
  'update',
  'info',
  'maintenance',
]);

export function normalizeAnnouncementCategory(
  value: unknown
): AnnouncementCategory {
  if (typeof value === 'string' && VALID_CATEGORIES.has(value as AnnouncementCategory)) {
    return value as AnnouncementCategory;
  }
  return 'update';
}

function sortAnnouncements(items: AnnouncementItem[]): AnnouncementItem[] {
  return [...items].sort((a, b) => {
    const pinDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
    if (pinDiff !== 0) return pinDiff;
    const tA = Date.parse(a.publishedAt) || 0;
    const tB = Date.parse(b.publishedAt) || 0;
    return tB - tA;
  });
}

export function loadAnnouncementsServer(): AnnouncementItem[] {
  try {
    if (!fs.existsSync(ANNOUNCEMENTS_CONFIG_PATH)) {
      return [];
    }
    const raw = fs.readFileSync(ANNOUNCEMENTS_CONFIG_PATH, 'utf-8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const cleaned: AnnouncementItem[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const id = typeof obj.id === 'string' ? obj.id.trim() : '';
      const title = typeof obj.title === 'string' ? obj.title.trim() : '';
      const body = typeof obj.body === 'string' ? obj.body.trim() : '';
      const publishedAt =
        typeof obj.publishedAt === 'string' && !Number.isNaN(Date.parse(obj.publishedAt))
          ? obj.publishedAt
          : new Date().toISOString();
      if (!id || !title) continue;
      cleaned.push({
        id,
        title,
        body,
        category: normalizeAnnouncementCategory(obj.category),
        publishedAt,
        pinned: Boolean(obj.pinned),
        pushedAt: typeof obj.pushedAt === 'string' ? obj.pushedAt : null,
      });
    }
    return sortAnnouncements(cleaned);
  } catch (err) {
    console.error('Failed to load announcements.json:', err);
    return [];
  }
}

export function saveAnnouncementsServer(items: AnnouncementItem[]): AnnouncementItem[] {
  const sorted = sortAnnouncements(items);
  writeJsonAtomicSync(ANNOUNCEMENTS_CONFIG_PATH, sorted);
  return sorted;
}
