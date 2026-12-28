import { readFileSync } from 'node:fs';
import { getPublicDocPath } from '../../../../src/lib/content-routes';
import { getAllDocsMeta } from '../../../../src/lib/docs';
import { datasetPath } from '../../../../scripts/lib/datasets.mjs';
import { repoPath } from './repo-root';

const key = (path: string) => path.replace(/^https?:\/\/[^/]+/, '').split(/[?#]/)[0].replace(/\/$/, '') || '/';

/** サイトの URL（パス）→ 記事の題名。資格の入口は資格名、記事でないページはパスのまま返す */
export function pageTitleOf(): (url: string) => string {
  const titles = new Map(getAllDocsMeta().map((m) => [key(getPublicDocPath(m.slug)), m.title]));
  const registry = JSON.parse(readFileSync(repoPath(datasetPath('config.qualification-registry')), 'utf8')) as { qualifications: { id: string; label: string }[] };
  titles.set('/', 'トップページ');
  titles.set('/exam', '資格試験の一覧');
  titles.set('/search', 'サイト内検索');
  for (const q of registry.qualifications) titles.set(`/exam/${q.id}`, `${q.label}の入口`);
  return (url) => titles.get(key(url)) ?? key(url);
}
