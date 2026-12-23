/** page-last-change.mjs — 公開パスの記事を最後に変えたコミットの日付と番号（週次レビューの「直近の変更」）。 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { SITE_CONTENT_ROOT } from './repository-paths.mjs';
import { parseLegacyRedirects } from './legacy-routes.mjs';

/** 正規の公開パス → 記事のフォルダ（public/_redirects の対応表を逆に引き、資格のフォルダと残りに分ける）。無ければ null */
export function articleDirOf(path, legacyRoutes, siteRoot = SITE_CONTENT_ROOT) {
  const slug = [...legacyRoutes].find(([, to]) => to === path)?.[0].replace('/docs/', '');
  if (!slug) return null;
  for (const category of readdirSync(siteRoot)) {
    if (!slug.startsWith(`${category}-`)) continue;
    const dir = join(siteRoot, category, slug.slice(category.length + 1));
    if (existsSync(join(dir, 'article.mdx'))) return dir;
  }
  return null;
}

let routes = null;
export function lastChangeOfPage(root, path) {
  routes ??= parseLegacyRedirects(readFileSync(join(root, 'public/_redirects'), 'utf8'));
  const dir = articleDirOf(path, routes);
  if (!dir) return null;
  const out = execFileSync('git', ['log', '-1', '--format=%cs %h', '--', relative(root, dir)], { cwd: root, encoding: 'utf8', maxBuffer: 1024 * 1024 }).trim();
  return out || null;
}
