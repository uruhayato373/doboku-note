#!/usr/bin/env tsx
/**
 * check-learning-entry.ts — 学習の入口が全ページ・全商品でそろっているかを 1 件ずつ照合する（DN-1563）。
 *
 * 見るもの（判定は src/lib/learning-entry-audit.ts）:
 *   goal      資格×段階（初めて・問題・記述・復習）の全組に、入口か無い理由がある（src/config/study-goals.json）
 *   url       公開記事の URL が決まり、重ならない
 *   next      公開記事の記事末に、次の 1 件か出さない理由がある（src/lib/primary-next.ts）
 *   thumbnail 公開記事の一覧の画像が、意味のタイルか写真に決まる（src/lib/thumb-tile.ts）
 *   resume    前回の続きの対象か、対象外か
 *   material  公開中の note 教材に、対象・形・画像がある（src/lib/material-identity.ts）
 *   sample    販売中の全商品に、公開中の記事の無料の見本がある（config/material-samples.json）
 *
 * Usage: npm run check-learning-entry                       # 件数と直すもの
 *        npm run check-learning-entry -- --out .tmp/x.json  # 1 件ずつの表も書く（Git 管理外の場所へ）
 * exit: 0=直すもの 0 / 1=あり / 2=検査不成立（どれかの対象が 0 件）
 * 先に記事の索引が要る（npm run refresh-indexes）。画面の見え方は見ない（site-visual-review の担当）。
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { REPO_ROOT } from '../lib/repository-paths.mjs';
import { auditLearningEntry, loadDocMetas, type AuditRow } from '../../src/lib/learning-entry-audit';
import { findLocalMdxFiles, readLocalPost } from '../../src/lib/local-post-reader';

const TAG = '[check-learning-entry]';
const UNITS = ['goal', 'url', 'next', 'thumbnail', 'resume', 'material', 'sample'];
const outAt = process.argv.indexOf('--out');
const files = new Map(findLocalMdxFiles().map((f) => [f.slug, f.relativePath]));
const rows = auditLearningEntry({
  docs: loadDocMetas(REPO_ROOT),
  body: (slug) => { const file = files.get(slug); return file ? readLocalPost(file) : null; },
});
const count = (unit: string, state?: AuditRow['state']) => rows.filter((r) => r.unit === unit && (!state || r.state === state)).length;
for (const unit of UNITS) console.log(`${TAG} ${unit}: 対象 ${count(unit)} 件 / 合格 ${count(unit, 'ok')} / 対象外 ${count(unit, 'na')} / 要修正 ${count(unit, 'ng')}`);
const ng = rows.filter((r) => r.state === 'ng');
for (const r of ng.slice(0, 50)) console.error(`${TAG} ✗ ${r.unit} ${r.id}: ${r.detail}`);
if (ng.length > 50) console.error(`${TAG} ほか ${ng.length - 50} 件`);
if (outAt > 0 && process.argv[outAt + 1]) {
  const file = resolve(process.argv[outAt + 1]!);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(rows, null, 1)}\n`);
  console.log(`${TAG} ${rows.length} 件を ${file} に書いた`);
}
const empty = UNITS.filter((unit) => count(unit, 'ok') === 0);
if (empty.length) { console.error(`${TAG} 検査不成立: 合格が 0 件の種類 ${empty.join('、')}`); process.exit(2); }
process.exit(ng.length ? 1 : 0);
