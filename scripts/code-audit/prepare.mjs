#!/usr/bin/env node
/**
 * prepare.mjs — /code-audit の層 2。Codex に読ませる領域を絞り、領域ごとの brief を書く（トークン 0）。
 *
 * 領域は scripts/lib/architecture-rules.mjs の AUDIT_AREAS。brief には
 *   - 対象ファイル（--changed なら前回の監査から変わったものを先頭に）と行数
 *   - 層 1（check-architecture）が既に拾っている構造の崩れ（Codex に再報告させない）
 *   - 領域ごとの観点
 * を書く。Codex の起動はしない（起動は /code-audit の親が行う。scripts から codex を起こさない＝image-rules の DN-1015）。
 *
 * Usage:
 *   node scripts/code-audit/prepare.mjs                # --changed と同じ。前回から変更のある領域だけ
 *   node scripts/code-audit/prepare.mjs --all          # 全領域
 *   node scripts/code-audit/prepare.mjs --area admin   # 1 領域
 *   node scripts/code-audit/prepare.mjs --record admin # 監査済みとして HEAD を記録する
 *   node scripts/code-audit/prepare.mjs --lens design          # 設計監査（理想形との差分）の brief 3 本。前回から 90 日未満なら「監査不要」
 *   node scripts/code-audit/prepare.mjs --lens design --all    # 日数に関係なく作る
 *   node scripts/code-audit/prepare.mjs --record design        # 設計監査を済みとして記録する
 *   --out <dir>（既定 .tmp/code-audit）・--json
 *
 * exit: 0 / 1 引数不正・git 失敗
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';
import { datasetPath } from '../lib/datasets.mjs';
import { todayJst } from '../lib/jst-date.mjs';
import { listFiles } from '../lib/fs-walk.mjs';
import { CODE_EXT } from '../lib/import-graph.mjs';
import { AUDIT_AREAS, LAYER_RULES, LARGE_FILE_LINES, DUP_WINDOW } from '../lib/architecture-rules.mjs';
import { analyze } from '../checks/check-architecture.mjs';
import { buildDesignBriefs } from './design-brief.mjs';

/** 設計監査（--lens design）の間隔。四半期 */
const DESIGN_INTERVAL_DAYS = 90;

const argv = process.argv.slice(2);
const arg = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const LAST = join(ROOT, datasetPath('state.code-audit-last'));
const OUT = join(ROOT, arg('--out') ?? '.tmp/code-audit');

const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();
const readLast = () => (existsSync(LAST) ? JSON.parse(readFileSync(LAST, 'utf8')) : { areas: {} });

const recordArea = arg('--record');
if (recordArea) {
  if (recordArea !== 'design' && !AUDIT_AREAS[recordArea]) { console.error(`未知の領域: ${recordArea}（${Object.keys(AUDIT_AREAS).join('・')}）`); process.exit(1); }
  const last = readLast();
  // feature ブランチは squash で消えるので、develop との分岐点を記録する（develop 上なら HEAD と同じ）
  let head;
  try { head = git('merge-base', 'HEAD', 'origin/develop'); } catch { head = git('rev-parse', 'HEAD'); }
  if (recordArea === 'design') last.design = { head, auditedAt: todayJst() };
  else last.areas[recordArea] = { head, auditedAt: todayJst() };
  mkdirSync(dirname(LAST), { recursive: true });
  writeFileSync(LAST, JSON.stringify(last, null, 2) + '\n');
  console.log(`[code-audit] ${recordArea} を監査済みとして記録（${head.slice(0, 12)}）`);
  process.exit(0);
}

if (arg('--lens') === 'design') {
  const last = readLast();
  const prev = last.design?.auditedAt;
  const ageDays = prev ? Math.floor((Date.parse(todayJst()) - Date.parse(prev)) / 86400000) : null;
  if (!argv.includes('--all') && ageDays != null && ageDays < DESIGN_INTERVAL_DAYS) {
    console.log(`[code-audit] 設計監査は ${prev}（${ageDays} 日前）に済み。次は ${DESIGN_INTERVAL_DAYS} 日後 → 監査不要（Codex は起動しない）`);
    process.exit(0);
  }
  const arch = analyze(ROOT);
  const known = [...arch.keys.layer, ...arch.keys.size, ...arch.keys.duplicate];
  const { briefs, scanned } = buildDesignBriefs(ROOT, known);
  if (!scanned.files || !scanned.edges) { console.error('[code-audit] 検査不成立: 走査 0 件'); process.exit(1); }
  for (const [area, md] of Object.entries(briefs)) {
    const out = join(OUT, `design-${area}`, 'brief.md');
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, md);
    console.log(`[code-audit] design-${area} → ${out.slice(ROOT.length + 1)}`);
  }
  console.log(`[code-audit] ${scanned.files} ファイル / import ${scanned.edges} 件から材料を作った（前回の設計監査: ${prev ?? 'なし'}）`);
  process.exit(0);
}

const only = arg('--area');
if (only && !AUDIT_AREAS[only]) { console.error(`未知の領域: ${only}（${Object.keys(AUDIT_AREAS).join('・')}）`); process.exit(1); }
const ALL = argv.includes('--all') || Boolean(only);
const last = readLast();

const codeFiles = (dirs) => dirs.flatMap((d) => listFiles(join(ROOT, d), {
  allowMissing: true,
  skipDir: (_p, name) => name === 'node_modules' || name.startsWith('.'),
  match: (_p, name) => CODE_EXT.test(name),
}).map((p) => p.slice(ROOT.length + 1)));

/** 前回の監査から変わったファイル。記録が無い・commit が消えたなら null（全部を対象にする） */
function changedSince(head, dirs) {
  if (!head) return null;
  try {
    return git('-c', 'core.quotepath=false', 'diff', '--name-only', `${head}..HEAD`, '--', ...dirs).split('\n').filter((f) => f && CODE_EXT.test(f));
  } catch { return null; }
}

const arch = analyze(ROOT);
const known = [...arch.keys.layer, ...arch.keys.cycle, ...arch.keys.size, ...arch.keys.duplicate];

const plan = [];
for (const [area, def] of Object.entries(AUDIT_AREAS)) {
  if (only && area !== only) continue;
  const files = codeFiles(def.dirs);
  const changed = ALL ? null : changedSince(last.areas[area]?.head, def.dirs);
  if (changed && changed.length === 0) { plan.push({ area, skip: true }); continue; }
  const lines = Object.fromEntries(files.map((f) => [f, readFileSync(join(ROOT, f), 'utf8').split('\n').length]));
  const inArea = (k) => def.dirs.some((d) => k.includes(`${d}/`));
  const focusFiles = changed ?? [];
  const brief = [
    `# コード監査 brief: ${area}`,
    '',
    `- 対象ディレクトリ: ${def.dirs.join('、')}（コード ${files.length} ファイル・${Object.values(lines).reduce((a, b) => a + b, 0)} 行）`,
    `- 範囲: ${changed ? `前回の監査（${last.areas[area].head.slice(0, 12)}）から変わった ${changed.length} ファイルを中心に。周辺は必要な分だけ読む` : '領域の全体（初回・または --all）'}`,
    `- 観点: ${def.focus}`,
    '',
    '## 層のルール（scripts/lib/architecture-rules.mjs）',
    ...LAYER_RULES.map((r) => `- ${r.id}: ${r.why}`),
    '',
    `## 機械検査が既に拾っているもの（再報告しない。巨大＝${LARGE_FILE_LINES} 行超・重複＝${DUP_WINDOW} 行一致）`,
    ...(known.filter(inArea).map((k) => `- ${k}`)),
    ...(known.some(inArea) ? [] : ['- なし']),
    '',
    ...(focusFiles.length ? ['## 変わったファイル（優先して読む）', ...focusFiles.map((f) => `- ${f}`), ''] : []),
    '## 対象ファイル（行数）',
    ...files.sort((a, b) => lines[b] - lines[a]).map((f) => `- ${f}（${lines[f]}）`),
    '',
  ].join('\n');
  const out = join(OUT, area, 'brief.md');
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, brief);
  plan.push({ area, files: files.length, changed: changed?.length ?? null, brief: out.slice(ROOT.length + 1) });
}

if (argv.includes('--json')) {
  console.log(JSON.stringify(plan, null, 2));
} else {
  for (const p of plan) {
    console.log(p.skip ? `[code-audit] ${p.area}: 前回の監査から変更なし → 監査不要` : `[code-audit] ${p.area}: ${p.files} ファイル${p.changed == null ? '（全体）' : `（変更 ${p.changed}）`} → ${p.brief}`);
  }
  if (plan.every((p) => p.skip)) console.log('[code-audit] 監査の要る領域はありません（Codex は起動しない）');
}
