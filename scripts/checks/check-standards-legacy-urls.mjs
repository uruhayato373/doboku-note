#!/usr/bin/env node
// 基準書の旧 URL（/chapters/<章>[/sections/<節>]・/part-NN）が、転送の先で実在のページに着くかを確かめる。既定は public/_redirects を手元で解いて照合、--live で本番へ問い合わせる（301→200）。
// 罠: 旧 URL は GSC・GA4 の記録（台帳 gsc.reports・ga4.reports）から集める（検索に出た・訪問された URL）。0 件なら検査不成立（exit 2）。--live は 1 件ずつ間を空ける。
/**
 * check-standards-legacy-urls.mjs（2026-12-03・国交省版を正本にし URL を番号の形へ変えたときの網羅確認）
 *
 *   npm run check-standards-legacy-urls              # 手元: _redirects で解いた行き先が、今のページ（章・節・文書）にあるか
 *   npm run check-standards-legacy-urls -- --live    # 本番: 旧 URL に GET し、最後に 200 で着くか（本番へ出したあと）
 *
 * 行き先のページの一覧は manifest と比較の結果（standards-chapter-merge.mjs の chapterHome）から作る。
 * exit: 0 すべて着く / 1 着かない URL がある / 2 検査不成立（旧 URL が 0 件・_redirects が読めない）
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { REPO_ROOT, SITE_CONTENT_ROOT } from '../lib/repository-paths.mjs';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { sleep } from '../lib/sleep.mjs';
import { SITE_ORIGIN } from '../lib/site-identity.mjs';
import { chapterHome } from '../../src/lib/standards-chapter-merge.mjs';
import { datasetDir } from '../lib/datasets.mjs';
import { isCliEntry } from '../lib/cli-run.mjs';

const args = parseCliArgs({ live: { type: 'boolean' }, limit: { type: 'string' } });
const ARTICLES = join(SITE_CONTENT_ROOT, 'standards-articles');
const LEGACY = /(\/standards\/[a-z0-9-]+\/[a-z0-9-]+\/(?:chapters\/[0-9][0-9/a-z-]*|part-\d+))/gu;

/** GSC・GA4 の記録（gsc.reports・ga4.reports）に出た旧 URL（重複なし） */
export function collectLegacyUrls(root = REPO_ROOT) {
  const urls = new Set();
  for (const id of ['gsc.reports', 'ga4.reports']) {
    const path = join(root, datasetDir(id));
    if (!existsSync(path)) continue;
    for (const file of readdirSync(path).filter((name) => name.endsWith('.json'))) {
      for (const m of readFileSync(join(path, file), 'utf8').matchAll(LEGACY)) urls.add(m[1].replace(/\/$/u, ''));
    }
  }
  return [...urls].sort();
}

/** _redirects の規則（静的は完全一致、動的は :name と * を解く）。最初に合ったものを返す */
export function parseRedirects(text) {
  const rules = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const [from, to, status] = line.split(/\s+/u);
    if (!from || !to) continue;
    const names = [];
    const pattern = from.replace(/[.+?^${}()|[\]\\]/gu, '\\$&').replace(/:([A-Za-z]\w*)/gu, (_, name) => { names.push(name); return '([^/]+)'; }).replace(/\*/gu, () => { names.push('splat'); return '(.*)'; });
    rules.push({ re: new RegExp(`^${pattern}$`, 'u'), names, to, status: Number(status ?? 301) });
  }
  return (path) => {
    for (const rule of rules) {
      const m = rule.re.exec(path);
      if (!m) continue;
      let to = rule.to;
      rule.names.forEach((name, i) => { to = to.replaceAll(`:${name}`, m[i + 1]); });
      return { to, status: rule.status };
    }
    return null;
  };
}

/** 今のページの一覧（文書・章・節） */
export function currentPages() {
  const comparison = JSON.parse(readFileSync(join(ARTICLES, 'comparison.json'), 'utf8'));
  const catalog = JSON.parse(readFileSync(join(SITE_CONTENT_ROOT, 'standards-library', 'catalog.json'), 'utf8'));
  const pages = new Set(['/standards']);
  for (const doc of catalog.documents) {
    pages.add(`/standards/${doc.agencyId}`);
    pages.add(`/standards/${doc.agencyId}/${doc.documentId}`);
    const manifestPath = join(ARTICLES, doc.agencyId, doc.documentId, 'manifest.json');
    if (!existsSync(manifestPath)) continue;
    for (const chapter of JSON.parse(readFileSync(manifestPath, 'utf8')).chapters) {
      const home = chapterHome(comparison, doc.agencyId, doc.documentId, chapter.chapterId);
      if (home.agencyId !== doc.agencyId || home.documentId !== doc.documentId) continue;
      pages.add(`/standards/${doc.agencyId}/${doc.documentId}/${chapter.chapterId}`);
      if (chapter.splitBySection) for (const s of chapter.sections) pages.add(`/standards/${doc.agencyId}/${doc.documentId}/${chapter.chapterId}-${s.number}`);
    }
  }
  return pages;
}

function liveStatus(url) {
  const r = spawnSync('curl', ['-sS', '-o', '/dev/null', '-L', '--max-redirs', '5', '-m', '30', '--ssl-no-revoke', '-w', '%{http_code} %{url_effective}', `${SITE_ORIGIN}${url}`], { encoding: 'utf8' });
  const [code, effective] = (r.stdout ?? '').trim().split(' ');
  return { code: Number(code), effective: (effective ?? '').replace(SITE_ORIGIN, '') };
}

async function main() {
  const legacy = collectLegacyUrls();
  if (legacy.length === 0) { console.error('[check-standards-legacy-urls] 旧 URL が 0 件（検査不成立）'); process.exit(2); }
  const redirectsPath = join(REPO_ROOT, 'public', '_redirects');
  if (!existsSync(redirectsPath)) { console.error('[check-standards-legacy-urls] public/_redirects が無い（検査不成立）'); process.exit(2); }
  const resolve = parseRedirects(readFileSync(redirectsPath, 'utf8'));
  const pages = currentPages();
  const targets = args.limit ? legacy.slice(0, Number(args.limit)) : legacy;
  const failures = [];
  for (const url of targets) {
    if (args.live) {
      const { code, effective } = liveStatus(url);
      if (code !== 200 || !pages.has(effective.replace(/\/$/u, ''))) failures.push(`${url} → ${code} ${effective}`);
      await sleep(300);
      continue;
    }
    let path = url;
    for (let hop = 0; hop < 5 && !pages.has(path); hop += 1) {
      const next = resolve(path);
      if (!next) break;
      path = next.to.replace(/#.*$/u, '');
    }
    if (!pages.has(path)) failures.push(`${url} → ${path}（ページが無い）`);
  }
  console.log(`[check-standards-legacy-urls] 旧 URL ${legacy.length} 件のうち ${targets.length} 件を${args.live ? '本番で' : '_redirects で'}検査 / 着かない ${failures.length} 件`);
  failures.slice(0, 30).forEach((line) => console.log(`  ✗ ${line}`));
  process.exit(failures.length > 0 ? 1 : 0);
}

if (isCliEntry(import.meta.url)) await main();
