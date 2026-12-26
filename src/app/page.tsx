import ArchiveExplorer from '../components/ArchiveExplorer';
import { loadArchiveListServer } from '@/lib/archives.server';
import { loadServerCategoryConfigSafe } from '@/lib/categoryClassifier.server';

export default function HomePage() {
  const initialArchives = loadArchiveListServer();
  const initialCategoryConfig = loadServerCategoryConfigSafe();
  return (
    <ArchiveExplorer
      initialArchives={initialArchives}
      initialCategoryConfig={initialCategoryConfig}
    />
  );
}
