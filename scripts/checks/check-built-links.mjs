#!/usr/bin/env node
/**
 * check-built-links.mjs — out/ の全ページの <a href> を走査し、内部リンクの行き先（ページ・見出し）の実在を数える
 * 使い方（先に `npm run build`。配信は要らない）:
 *   npm run check-built-links                       # out/ を走査
 *   npm run check-built-links -- --out /path/to/out  # 別の書き出し（読むだけ）
 * CI の build ジョブが書き出しの直後に毎回回す。手元では最後に build した out/ を見るので、古い書き出しだと直した切れも出る。
 * 分け方: 正常 / 要修正（行き先が無い・転送を挟む・見出しが無い）/ 対象外（外部サイト・mailto など）/ 未判定（API・テキスト指定の移動）
 * check-relative-links.mjs は原稿（.md）の相対リンク、こちらは書き出した HTML の実出力を見る。
 * exit: 0=要修正なし / 1=要修正あり / 2=検査不成立（ページか内部リンクが 0 件）
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { listBuiltRoutes } from './audit-ad-safety.mjs';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { isCliEntry } from '../lib/cli-run.mjs';
import { judgeLink, parsePage, redirectMatcher } from '../lib/built-links.mjs';
import { REPO_ROOT } from '../lib/repository-paths.mjs';
import { SITE_ORIGIN } from '../lib/site-identity.mjs';

const TAG = '[check-built-links]';

/** 書き出し先を走査して件数と要修正の一覧を返す */
export function auditBuiltLinks(outDir, redirectsText) {
  const pages = new Map();
  for (const route of listBuiltRoutes(outDir)) {
    const file = [join(outDir, `${route === '/' ? 'index' : route.slice(1)}.html`), join(outDir, route.slice(1), 'index.html')].find((f) => existsSync(f));
    pages.set(route, parsePage(readFileSync(file, 'utf8')));
  }
  const site = {
    origin: SITE_ORIGIN,
    pages,
    isFile: (path) => { const f = join(outDir, path); return existsSync(f) && statSync(f).isFile(); },
    redirects: redirectMatcher(redirectsText),
  };
  const counts = { total: 0, ok: 0, fix: 0, excluded: 0, unjudged: 0 };
  const reasons = {};
  const broken = new Map();
  for (const [route, page] of pages) {
    for (const href of page.links) {
      const { kind, reason, target } = judgeLink(href, route, site);
      counts.total += 1;
      counts[kind] += 1;
      if (reason) reasons[`${kind}:${reason}`] = (reasons[`${kind}:${reason}`] ?? 0) + 1;
      if (kind !== 'fix') continue;
      const key = `${reason} ${target}`;
      const entry = broken.get(key) ?? broken.set(key, { reason, target, count: 0, from: route }).get(key);
      entry.count += 1;
    }
  }
  return { pages: pages.size, counts, reasons, broken: [...broken.values()].sort((a, b) => b.count - a.count) };
}

function main() {
  const args = parseCliArgs({ out: { type: 'string', default: join(REPO_ROOT, 'out') } });
  if (!existsSync(args.out)) { console.error(`${TAG} 書き出しが無い: ${args.out}（先に npm run build）— 検査不成立`); return 2; }
  const redirectsFile = [join(args.out, '_redirects'), join(REPO_ROOT, 'public', '_redirects')].find((f) => existsSync(f));
  const r = auditBuiltLinks(args.out, redirectsFile ? readFileSync(redirectsFile, 'utf8') : '');
  const { total, ok, fix, excluded, unjudged } = r.counts;
  console.log(`${TAG} ページ ${r.pages} / リンク 総数 ${total} = 正常 ${ok} + 要修正 ${fix} + 対象外 ${excluded} + 未判定 ${unjudged}`);
  for (const [k, n] of Object.entries(r.reasons).sort((a, b) => b[1] - a[1])) console.log(`  ${n}  ${k}`);
  for (const b of r.broken.slice(0, 20)) console.log(`  - ${b.reason}: ${b.target}（${b.count} 本・例 ${b.from}）`);
  const dir = join(REPO_ROOT, '.tmp');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'built-links.json'), `${JSON.stringify(r, null, 2)}\n`);
  if (!r.pages || total - excluded === 0) { console.error(`${TAG} 内部リンクを 1 本も検査していない — 検査不成立`); return 2; }
  return fix ? 1 : 0;
}

if (isCliEntry(import.meta.url)) process.exitCode = main();
