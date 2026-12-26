#!/usr/bin/env node
/**
 * check-note-pdf-text.mjs — note の配布 PDF に、原稿で直した文が反映されているかを照合する（読み取りだけ・約 15 秒）。
 * ---------------------------------------------------------------------------
 * 起点: 2026-12-25（DN-1545）。答案 8 本の本文だけを直し、購入者が受け取る PDF に制度の誤りが残っていた。
 * magazine-pdf.json の各記事について、今の原稿から載せる文を取り出し、PDF（手元 → Drive vault）の文字に無い文を出す。
 * 既に分かっている差は .claude/config/note-pdf-text-baseline.json に印だけ置き、新しい差だけを失敗にする。
 * 見るのは手元か Drive の台帳にある版で、note に実際に付いている版ではない（差し替えたら Drive へ登録する）。
 * PDF は Git に無いので CI では回さない。土曜の収集の note-live 段が、note の同期の前に回す。
 *
 * 使い方:
 *   npm run check-note-pdf-text                      # 新しい差だけ
 *   npm run check-note-pdf-text -- --all             # 既知の差も件数で出す
 *   npm run check-note-pdf-text -- --update-baseline --except <noteId,…>  # 今の差を既知にする（直す予定の記事は除く）
 * 直し方: magazine-to-pdf で作り直す → note の添付を差し替える（運営者の承認が要る）→ Drive へ登録する。
 * exit: 0 = 新しい差なし / 1 = 新しい差あり / 2 = 検査不成立（PDF を読めた数が少ない・pdftotext が無い）
 */
import { execFile } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { globSync } from 'glob';
import matter from 'gray-matter';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { driveGroupFor, loadDriveConfig, loadDriveManifest, resolveVaultRoot, toVaultRel, vaultAbsFor, vaultRelFor } from '../lib/drive-vault.mjs';
import { extract } from '../lib/magazine-extract.mjs';
import { missingInPdf, newlyMissing, sentenceMark } from '../lib/note-pdf-text.mjs';
import { REPO_ROOT } from '../lib/repository-paths.mjs';

const TAG = '[check-note-pdf-text]';
const BASELINE = join(REPO_ROOT, '.claude/config/note-pdf-text-baseline.json');
const run = promisify(execFile);
const args = parseCliArgs({ all: { type: 'boolean' }, 'update-baseline': { type: 'boolean' }, except: { type: 'string' } });

const cfg = loadDriveConfig();
const manifest = loadDriveManifest().entries ?? {};
const vault = resolveVaultRoot({ cfg }).root;

/** PDF の置き場。手元に無ければ Drive の台帳に載っているものを直接読む（取り寄せない）。記事直下より pdf/ を優先する。 */
function locate(dir, name) {
  for (const rel of [`${dir}/pdf/${name}`, `${dir}/${name}`].map(toVaultRel)) {
    if (existsSync(join(REPO_ROOT, rel))) return { path: join(REPO_ROOT, rel) };
    if (!manifest[rel]) continue;
    const abs = vault && vaultAbsFor(vault, vaultRelFor(rel, driveGroupFor(rel, cfg)));
    return abs && existsSync(abs) ? { path: abs } : { unreadable: true };
  }
  return null;
}

async function inspect({ spec, article }) {
  const src = `${spec.srcDir}/${article.src}`;
  const found = locate(dirname(src), `${article.out}.pdf`);
  if (!found) return { src, state: 'none' };
  if (found.unreadable) return { src, state: 'error', error: 'Drive の実体を読めない' };
  try {
    const { content, data } = matter(readFileSync(join(REPO_ROOT, src), 'utf8'));
    const { stdout } = await run('pdftotext', [found.path, '-'], { maxBuffer: 5e7, timeout: 60_000 });
    return { src, state: 'read', noteId: data.noteId, key: `${src}#${article.out}`, missing: missingInPdf(extract(content, article).md, stdout) };
  } catch (e) {
    return { src, state: 'error', error: e.message.split('\n')[0] };
  }
}

const jobs = globSync('content/note/**/magazine-pdf*.json', { cwd: REPO_ROOT }).sort().flatMap((p) => {
  const spec = JSON.parse(readFileSync(join(REPO_ROOT, p), 'utf8'));
  return (spec.articles ?? []).map((article) => ({ spec, article }));
});
const results = [];
let next = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  while (next < jobs.length) results.push(await inspect(jobs[next++]));
}));
results.sort((a, b) => a.src.localeCompare(b.src));

const read = results.filter((r) => r.state === 'read');
const errors = results.filter((r) => r.state === 'error');
const none = results.length - read.length - errors.length;
console.log(`${TAG} 対象 ${results.length} 件 / 照合 ${read.length} 件 / 配布 PDF なし ${none} 件 / 読めない ${errors.length} 件`);
for (const e of errors.slice(0, 5)) console.error(`  読めない ${e.src}: ${e.error}`);
if (!read.length || errors.length > results.length * 0.05) {
  console.error(`${TAG} 検査不成立: PDF を十分に読めていない（Google ドライブのアプリと pdftotext を確かめる）`);
  process.exit(2);
}

if (args.updateBaseline) {
  const except = new Set((args.except ?? '').split(',').filter(Boolean));
  const known = {};
  for (const r of read) if (r.missing.length && !except.has(r.noteId)) known[r.key] = r.missing.map(sentenceMark).sort();
  const _doc = '配布 PDF と原稿の既知の差（check-note-pdf-text）。原稿にあって PDF に無い文の sha256 の先頭 12 桁。--update-baseline で書く。PDF を作り直したら減らす。';
  writeFileSync(BASELINE, JSON.stringify({ _doc, known }, null, 1) + '\n');
  console.log(`${TAG} 基準線を書いた: ${Object.keys(known).length} 件`);
  process.exit(0);
}

const { known } = JSON.parse(readFileSync(BASELINE, 'utf8'));
const fresh = read.map((r) => ({ ...r, fresh: newlyMissing(r.missing, known[r.key]) })).filter((r) => r.fresh.length);
if (args.all) console.log(`${TAG} 既知の差が残る PDF ${read.filter((r) => r.missing.length).length - fresh.length} 件`);
if (!fresh.length) {
  console.log(`${TAG} OK 原稿より古い PDF は増えていない`);
  process.exit(0);
}
console.error(`${TAG} 原稿で直した文が PDF に無い: ${fresh.length} 件`);
for (const r of fresh) console.error(`  ${r.noteId ?? '-'} ${r.src}\n      ${r.fresh.length} 文: ${r.fresh[0].slice(0, 60)}`);
process.exit(1);
