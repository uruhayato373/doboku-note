#!/usr/bin/env node
/**
 * build-pe-study-articles.mjs — 技術士 建設部門の教材選びで使う「収録記事 → 年度・区分・単品の note キー」の対応表を作る。
 *
 * 使い方:
 *   npm run build-pe-study-articles              # src/config/pe-construction-articles.json を書く（refresh-indexes からも回る）
 *   npm run build-pe-study-articles -- --check   # 書かずに、今の台帳から作った表と一致するかだけ見る
 *
 * 入力: config/products.json の members（収録の正本）・公開記事の索引（state.note-published）・マガジンの収録の実測（note.magazines）。
 * 罠: 題名から年度や区分を読み取れない記事は null のまま残す（予想と本試験を推測で分けない）。画面はその記事を「全範囲」にだけ含める。
 */
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { REPO_ROOT } from '../lib/repository-paths.mjs';
import { readDataset } from '../lib/dataset-io.mjs';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { writeJson } from '../lib/json-io.mjs';
import { classifyPeArticle, collectPeArticles } from '../lib/pe-study-articles.mjs';

const OUT = join(REPO_ROOT, 'src', 'config', 'pe-construction-articles.json');
const args = parseCliArgs({ check: { type: 'boolean' } });
const { articles, missing } = collectPeArticles({
  products: readDataset(REPO_ROOT, 'config.products').products,
  published: readDataset(REPO_ROOT, 'state.note-published').items,
  magazines: readDataset(REPO_ROOT, 'note.magazines').magazines,
}, classifyPeArticle);
const refs = Object.keys(articles);
if (!refs.length || missing.length) {
  console.error(`[build-pe-study-articles] ✗ 対象 ${refs.length + missing.length} 件・販売先が分からない記事 ${missing.length} 件: ${missing.join(', ')}`);
  process.exit(1);
}
const unknown = refs.filter((r) => !articles[r].kind || !articles[r].section);
const next = { _doc: '自動生成（npm run build-pe-study-articles）。手で書かない。', articles };
const same = (() => { try { return JSON.stringify(JSON.parse(readFileSync(OUT, 'utf8'))) === JSON.stringify(next); } catch { return false; } })();
if (args.check && !same) { console.error('[build-pe-study-articles] ✗ 対応表が古い → npm run build-pe-study-articles'); process.exit(1); }
if (!args.check && !same) writeJson(REPO_ROOT, 'src/config/pe-construction-articles.json', next);
console.log(`[build-pe-study-articles] ✓ ${refs.length} 記事（分類できない ${unknown.length} 件）${same ? '・変更なし' : ''}`);
