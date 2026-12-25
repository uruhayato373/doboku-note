#!/usr/bin/env node
// 共通仕様書などの改定で、変わった条と、読み直す記事・過去問を出す（読み取り専用）。--old に旧版の git ref か章の .md を置いたフォルダを渡す。
// 罠: 同じ発行機関の旧版と新版を比べる道具で、機関どうしの違いは /standards/compare（build-standards-comparison）。結果は候補で、移動・削除の確定と本文の修正は人が行う。
/**
 * 使い方:
 *   npm run report-standards-revision-impact -- --old <git ref>             # 取り込む前のコミットと作業ツリーを比べる
 *   npm run report-standards-revision-impact -- --old <フォルダ> --document mlit/common
 *   --json で全件を JSON に出す
 *
 * 終了コード: 0 = 比べ終えた（影響の有無は問わない） / 1 = 検査不成立（読めない章がある・比べた条が 0・参照が 0）
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { NOTE_CONTENT_ROOT, REPO_ROOT, SITE_CONTENT_ROOT } from '../lib/repository-paths.mjs';
import { listSiteMdx } from '../lib/mdx-files.mjs';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { createOutput, isCliEntry, runAsCli } from '../lib/cli-run.mjs';
import { datasetPath } from '../lib/datasets.mjs';
import { listFiles } from '../lib/fs-walk.mjs';
import { readJson } from '../lib/json-io.mjs';
import { publicPathFromSlug } from '../lib/url-normalization.mjs';
import { figuresNear, manuscriptImpact, productsContaining } from '../lib/standards-revision-materials.mjs';
import { diffEditions, referenceImpact, standardReferences } from '../lib/standards-revision-impact.mjs';

const CHAPTER_FILE = /^(\d+-\d+)\.md$/u;
const git = (...args) => execFileSync('git', ['-C', REPO_ROOT, ...args], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });

function readChapters(names, read) {
  const chapters = new Map();
  for (const name of names) {
    const id = CHAPTER_FILE.exec(name)?.[1];
    if (!id) continue;
    try {
      const markdown = read(name);
      chapters.set(id, markdown.trim() ? markdown : null);
    } catch {
      chapters.set(id, null);
    }
  }
  return chapters;
}

const chaptersFromDirectory = (directory) => readChapters(readdirSync(directory), (name) => readFileSync(join(directory, name), 'utf8'));

function chaptersFromRef(ref, directory) {
  const names = git('ls-tree', '--name-only', `${ref}:${directory}`).split('\n');
  return readChapters(names, (name) => git('show', `${ref}:${directory}/${name}`));
}

/** 読み直す記事・変わった条から、note・Kindle の原稿、PDF、販売中の商品へたどる */
function traceMaterials(diff, impacts, document) {
  const affected = {
    articles: new Set([...diff.articles].filter(([, entry]) => !['same', 'added'].includes(entry.state)).map(([number]) => number)),
    pages: new Set([
      ...impacts.map((i) => publicPathFromSlug(relative(SITE_CONTENT_ROOT, dirname(join(REPO_ROOT, i.file))).split('/').join('-'))).filter(Boolean),
      ...[...diff.articles].filter(([, entry]) => entry.state !== 'same').map(([number]) => `/standards/${document}/${number.split('-').slice(0, 2).join('-')}`),
    ]),
  };
  const files = [NOTE_CONTENT_ROOT, join(REPO_ROOT, 'content', 'kindle')].flatMap((dir) => listFiles(dir, { ext: '.md', allowMissing: true }));
  const manuscripts = [];
  // 変わった条も読み直す記事も無ければ照合していないので、照合した本数は 0 と出す
  const targets = affected.articles.size || affected.pages.size ? files : [];
  for (const file of targets) {
    const reasons = manuscriptImpact(readFileSync(file, 'utf8'), affected);
    if (reasons.length) manuscripts.push({ file: relative(REPO_ROOT, file), reasons });
  }
  const products = productsContaining(new Set(manuscripts.map((m) => m.file)), readJson(REPO_ROOT, datasetPath('config.products')).products)
    .map((p) => ({ id: p.id, channel: p.channel, claimsPdf: /PDF/u.test(`${p.catalog?.title ?? ''}${p.catalog?.description ?? ''}`), descriptionNamesStandard: /仕様書/u.test(p.catalog?.description ?? '') }));
  return { checkedManuscripts: targets.length, manuscripts, products };
}

export function run({ argv = [], quiet = false } = {}) {
  const out = createOutput({ quiet });
  const args = parseCliArgs({ old: { type: 'string' }, document: { type: 'string', default: 'mlit/common' }, json: { type: 'boolean' } }, argv);
  const { document } = args;
  if (typeof args.old !== 'string' || !/^[a-z-]+\/[a-z0-9-]+$/u.test(document)) {
    out.error('使い方: npm run report-standards-revision-impact -- --old <git ref か章のフォルダ> [--document mlit/common] [--json]');
    return out.result(1);
  }
  const current = join(SITE_CONTENT_ROOT, 'standards-articles', document, 'chapters');
  let before;
  let after;
  try {
    before = existsSync(args.old) ? chaptersFromDirectory(args.old) : chaptersFromRef(args.old, relative(REPO_ROOT, current));
    after = chaptersFromDirectory(current);
  } catch (error) {
    out.error(`検査不成立: 版を読めない（${String(error.stderr || error.message).trim().split('\n')[0]}）`);
    return out.result(1);
  }
  const diff = diffEditions(before, after);
  const count = Object.fromEntries(['same', 'changed', 'moved', 'split', 'unidentified', 'removed', 'added'].map((state) => [state, [...diff.articles.values()].filter((entry) => entry.state === state).length]));

  let references = 0;
  const impacts = [];
  const files = listSiteMdx().filter((file) => !relative(SITE_CONTENT_ROOT, file).startsWith('standards-'));
  for (const file of files) {
    const mdx = readFileSync(file, 'utf8');
    for (const reference of standardReferences(mdx, document)) {
      references += 1;
      const impact = referenceImpact(reference, diff);
      if (impact) impacts.push({ file: relative(REPO_ROOT, file), ...reference, ...impact, figures: figuresNear(mdx, reference.line) });
    }
  }
  const changes = [...diff.articles].filter(([, entry]) => entry.state !== 'same').map(([number, entry]) => ({ number, ...entry }));
  const materials = traceMaterials(diff, impacts, document);
  const problems = [
    diff.failedChapters.length && `読めない章 ${diff.failedChapters.join('・')}`,
    diff.compared === 0 && '旧版の条が 0',
    count.same + count.changed + count.moved + count.split + count.unidentified + count.added === 0 && '新版の条が 0',
    references === 0 && '記事からの参照が 0',
  ].filter(Boolean);

  if (args.json) out.log(JSON.stringify({ document, old: args.old, compared: diff.compared, count, failedChapters: diff.failedChapters, references, changes, impacts, materials, problems }, null, 2));
  else {
    out.log(`${document} の改定の影響: 旧版 ${before.size} 章・新版 ${after.size} 章 / 旧版の条 ${diff.compared} を比較`);
    out.log(`  同じ ${count.same}・内容変更 ${count.changed}・番号の移動の候補 ${count.moved}・分割の候補 ${count.split}・未同定 ${count.unidentified}・削除の候補 ${count.removed}・追加 ${count.added}`);
    out.log(`  記事 ${files.length} 本の参照 ${references} 件を照合 / 読み直しの候補 ${impacts.length} 件（条を特定 ${impacts.filter((i) => i.kind === 'article').length}）`);
    for (const change of changes) out.log(`  [${change.state}] ${change.title}${change.to ? ` → ${[change.to].flat().join('・')}` : ''}`);
    for (const impact of impacts) {
      out.log(`  ${impact.file}:${impact.line}${impact.question ? ` 問題 No.${impact.question}` : ''} ${impact.href}`);
      for (const reason of impact.reasons) out.log(`    → ${reason}`);
      if (impact.figures.length) out.log(`    図: ${impact.figures.join('・')}`);
    }
    out.log(`  note・Kindle の原稿 ${materials.checkedManuscripts} 本を照合 / 読み直しの候補 ${materials.manuscripts.length} 本 / 収録する商品 ${materials.products.length} 件`);
    for (const m of materials.manuscripts) out.log(`  ${m.file}: ${m.reasons.map((r) => `${r.line} 行目 ${r.reason}`).join(' / ')}`);
    for (const p of materials.products) out.log(`  商品 ${p.id}（${p.channel}）${p.claimsPdf ? '・PDF を作り直す' : ''}${p.descriptionNamesStandard ? '・説明文にも仕様書の記述あり' : ''}`);
  }
  if (problems.length) out.error(`検査不成立: ${problems.join(' / ')}。「変更なし」と読まないこと`);
  return out.result(problems.length ? 1 : 0);
}

if (isCliEntry(import.meta.url)) runAsCli(run);
