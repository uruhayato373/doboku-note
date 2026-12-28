#!/usr/bin/env node
/**
 * check-admin-ui-debt.mjs — 管理画面のページに残る「生のカード」と「インライン style」をラチェットで減らす
 * ---------------------------------------------------------------------------
 * なぜ必要か（DN-0432）:
 *   管理画面のページは globals.css の .card と style={{…}} を直接書いてきた。余白を `.card + .card`
 *   （直後がカードのときだけ）で決めていたため、間に別の箱が入るとカード同士がくっついた（PR #684）。
 *   shadcn/ui の部品（components/ui/*）とレイアウト部品（components/layout.tsx）へ移すにあたり、
 *   移行済みのページに生の書き方が戻らないよう、ページごとの件数を基準値として固定する。
 *
 * 数えるもの（tools/admin-app/src/app/ と src/components/ の .tsx。部品そのものの components/ui と components/admin は除く）:
 *   rawCard      className に単語 "card" を含む（"card" / "card warn-border" など。"card-grid" 等は数えない）
 *   inlineStyle  style={{ の出現
 *   rawTable     生の <table（2026-09-29 追加。表は components/admin の TableFrame＋shadcn の Table 部品で組む）
 *   rawBadge     className に単語 "badge" を含む（状態表示は components/admin の StatusBadge＝shadcn の Badge）
 *   uiCard       shadcn の <Card> をページで直に組む（2026-10-25 追加・DN-0851。区画は PanelCard、数字 1 つは StatCard）
 *   uiBadge      shadcn の <Badge> をページで直に使う（状態は StatusBadge の tone）
 *   handTable    表を手で組む（<TableFrame> と shadcn の <Table>）。一覧は DataTable（並べ替え・絞り込み・ページ送り）で作り、
 *                行・列の結合や合計行など形の違う表だけ TableFrame に残す
 *   handChip     絞り込みを filterbar・chip のクラスで手で組む（2026-11-06 追加。components/admin の FilterBar・FilterChip を使う）
 *   tableInCard  表をカード（PanelCard）に入れる（2026-12-28 追加。表は Section の見出しの下か、ページに直に置く）
 *   looseStat    StatCard をページで直に並べる（StatRow を使う。1 画面 4 つまでを型が守る）
 *   sideRail     右に常設する欄（<aside>。絞り込みは表の上の FilterBar・FilterSelect、詳細は DetailSheet。文書の目次だけは可）
 *
 * 判定:
 *   基準値（.claude/config/admin-ui-debt-baseline.json）より増えたページがあれば exit 1。
 *   基準値に無いページ（新規）は 0 件でなければ exit 1。減ったページは info で知らせる（--update で基準値を下げる）。
 *   対象ファイルが 0 件なら exit 2（検査不成立）。
 *
 * 使い方:
 *   node scripts/checks/check-admin-ui-debt.mjs            # 検査
 *   node scripts/checks/check-admin-ui-debt.mjs --update   # 今の件数で基準値を書き直す（減らしたときだけ使う）
 *   node scripts/checks/check-admin-ui-debt.mjs --json
 * ---------------------------------------------------------------------------
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { todayJst } from '../lib/jst-date.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';
import { listFiles } from '../lib/fs-walk.mjs';
import { isCliEntry } from '../lib/cli-run.mjs';

const APP_DIR = join(ROOT, 'tools/admin-app/src/app');
const COMPONENTS_DIR = join(ROOT, 'tools/admin-app/src/components');
const PARTS = /components\/(ui|admin)\//;
const BASELINE = join(ROOT, '.claude/config/admin-ui-debt-baseline.json');
const TAG = '[check-admin-ui-debt]';

const RE_CLASSNAME = /className=(?:"([^"]*)"|'([^']*)'|\{`([^`]*)`\})/g;
const RE_STYLE = /style=\{\{/g;
const RE_TABLE = /<table\b/g;
const RE_UI_CARD = /<Card[\s>]/g;
const RE_UI_BADGE = /<Badge[\s>]/g;
const RE_HAND_TABLE = /<TableFrame[\s>]|<Table[\s>]/g;
const RE_HAND_CHIP = /className="filterbar\b|<Link\b[^>]*className=(\{\s*'chip'|"chip")/g;
const RE_LOOSE_STAT = /<StatCard[\s>]/g;
const RE_SIDE_RAIL = /<aside[\s>]/g;
const RE_PANEL = /<PanelCard\b[\s\S]*?<\/PanelCard>/g;
export const KEYS = ['rawCard', 'inlineStyle', 'rawTable', 'rawBadge', 'uiCard', 'uiBadge', 'handTable', 'handChip', 'tableInCard', 'looseStat', 'sideRail'];
const LABEL = { rawCard: '生の card クラス', inlineStyle: 'インライン style', rawTable: '生の <table>', rawBadge: '生の badge クラス', uiCard: 'shadcn の Card の直接利用', uiBadge: 'shadcn の Badge の直接利用', handTable: '手で組んだ表', handChip: '手で組んだ絞り込み', tableInCard: 'カードの中の表', looseStat: 'StatCard の直接利用', sideRail: '右に常設した欄' };

/** ソース 1 本の件数を数える（テストから使う純関数）。 */
export function countDebt(src) {
  let rawCard = 0;
  let rawBadge = 0;
  for (const m of src.matchAll(RE_CLASSNAME)) {
    const cls = (m[1] ?? m[2] ?? m[3] ?? '').split(/\s+/);
    if (cls.includes('card')) rawCard++;
    if (cls.includes('badge')) rawBadge++;
  }
  // 'badge ' + 変数 のように組み立てる書き方も数える
  rawBadge += (src.match(/className=\{\s*['"`]badge\b/g) || []).length;
  const inlineStyle = (src.match(RE_STYLE) || []).length;
  const rawTable = (src.match(RE_TABLE) || []).length;
  const uiCard = (src.match(RE_UI_CARD) || []).length;
  const uiBadge = (src.match(RE_UI_BADGE) || []).length;
  const handTable = (src.match(RE_HAND_TABLE) || []).length;
  const handChip = (src.match(RE_HAND_CHIP) || []).length;
  const tableInCard = (src.match(RE_PANEL) || []).filter((b) => /<DataTable[\s>]|<TableFrame[\s>]/.test(b)).length;
  const looseStat = (src.match(RE_LOOSE_STAT) || []).length;
  const sideRail = (src.match(RE_SIDE_RAIL) || []).length;
  return { rawCard, inlineStyle, rawTable, rawBadge, uiCard, uiBadge, handTable, handChip, tableInCard, looseStat, sideRail };
}

/** 基準値と比べる（テストから使う純関数）。 */
export function compare(current, baseline) {
  const regressions = [];
  const improvements = [];
  for (const [file, now] of Object.entries(current)) {
    const base = baseline[file] ?? {};
    for (const key of KEYS) {
      // 基準値に無い項目（あとから足した rawTable 等）は、そのページの基準値が作られていれば 0 とみなす
      if ((now[key] ?? 0) > (base[key] ?? 0)) regressions.push({ file, key, base: base[key] ?? 0, now: now[key] ?? 0, isNew: !(file in baseline) });
      else if ((now[key] ?? 0) < (base[key] ?? 0)) improvements.push({ file, key, base: base[key] ?? 0, now: now[key] ?? 0 });
    }
  }
  return { regressions, improvements };
}

function main() {
  const argv = process.argv.slice(2);
  const scanned = (dir) => listFiles(dir, { ext: '.tsx', followLinks: true, allowMissing: true });
  const files = [...scanned(APP_DIR), ...scanned(COMPONENTS_DIR).filter((f) => !PARTS.test(relative(ROOT, f).split(sep).join('/')))];
  if (!files.length) {
    console.error(`${TAG} 検査不成立: ${relative(ROOT, APP_DIR)} に .tsx が 1 件も無い`);
    return 2;
  }
  const current = {};
  for (const f of files) {
    const c = countDebt(readFileSync(f, 'utf8'));
    if (KEYS.some((k) => c[k])) current[relative(ROOT, f).split(sep).join('/')] = c;
  }
  const totals = Object.fromEntries(KEYS.map((k) => [k, Object.values(current).reduce((n, c) => n + (c[k] ?? 0), 0)]));
  const summary = KEYS.map((k) => `${LABEL[k]} ${totals[k]} 件`).join('・');

  if (argv.includes('--update')) {
    const doc = {
      _comment: 'check-admin-ui-debt のラチェット基準値。ページごとの生 card クラス・インライン style・生の <table>・生の badge クラス・shadcn の Card と Badge の直接利用・手で組んだ表・カードの中の表・StatCard の直接利用・右に常設した欄の件数。増えたら CI が落ちる。shadcn 部品へ移して減らしたら `node scripts/checks/check-admin-ui-debt.mjs --update` で下げる（DN-0432）。',
      _updatedAt: todayJst(),
      totals,
      files: Object.fromEntries(Object.entries(current).sort(([a], [b]) => a.localeCompare(b))),
    };
    writeFileSync(BASELINE, JSON.stringify(doc, null, 2) + '\n', 'utf8');
    console.log(`${TAG} 基準値を更新: ページ ${files.length} 本を実検査 / ${summary}`);
    return 0;
  }

  if (!existsSync(BASELINE)) {
    console.error(`${TAG} 検査不成立: 基準値 ${relative(ROOT, BASELINE)} が無い（--update で作る）`);
    return 2;
  }
  const baseline = JSON.parse(readFileSync(BASELINE, 'utf8')).files ?? {};
  const { regressions, improvements } = compare(current, baseline);

  if (argv.includes('--json')) {
    console.log(JSON.stringify({ checked: files.length, totals, regressions, improvements }, null, 2));
  } else {
    console.log(`${TAG} ページ ${files.length} 本を実検査 / ${summary}`);
    for (const r of regressions) {
      const what = LABEL[r.key];
      console.log(`  ✗ ${r.file}: ${what} ${r.base} → ${r.now}${r.isNew ? '（新規ページは 0 件にする）' : ''}`);
    }
    for (const i of improvements) {
      const what = LABEL[i.key];
      console.log(`  info ${i.file}: ${what} ${i.base} → ${i.now}（--update で基準値を下げる）`);
    }
    if (!regressions.length) console.log(`${TAG} ✓ 増えたページなし`);
    else console.log(`${TAG} components/admin（一覧は DataTable・表の見出しは Section・数字は StatRow・状態は StatusBadge・絞り込みは FilterBar と FilterSelect）と components/layout.tsx を使う`);
  }
  return regressions.length ? 1 : 0;
}

if (isCliEntry(import.meta.url)) process.exitCode = main();
