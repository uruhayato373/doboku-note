#!/usr/bin/env node
/**
 * backlog-sweep-pick.mjs
 * ---------------------------------------------------------------------------
 * /backlog-sweep の「次に何をやるか」を**コードで決める**（CLAUDE.md §5）。
 * ルーティング・環境判定をモデルに委ねないための選定器。read-only。
 *
 *   node scripts/ops/backlog-sweep-pick.mjs                 # 人が読む形
 *   node scripts/ops/backlog-sweep-pick.mjs --json          # sweep が読む形
 *   node scripts/ops/backlog-sweep-pick.mjs --limit 3       # 実行候補の件数（既定 2）
 *   node scripts/ops/backlog-sweep-pick.mjs --classify 0    # 分類待ちを出さない
 *
 * 選定規則:
 *   - 緊急不具合 → 期限7日以内 → 収益寄与と工数の比。根拠は priority に出す。
 *   - **🟣 判断待ちは自動選定しない**（ユーザー判断が要る）
 *   - `[進行中]` は自動選定しない（別セッション・Codex との競合防止）
 *   - 開始月が来月以降のカードも候補から外す。**単独で回せるか（ユーザーの手・対話が要るか）は選定側の
 *     モデルが本文を読んで判断する**（旧 [実行:] 軸は 2026-08-26 廃止＝タグに凍結すると陳腐化）
 *   - `[種類:]` 欠けは「分類待ち」キューに載る（`missing` で何が欠けているかを返す）
 *
 * 検査ゼロを PASS と呼ばない（§9）: カード総数・選定可能数・除外内訳を必ず出す。
 * 「選べるタスクが 0 件」と「backlog が空」は別物として表示する。
 * ---------------------------------------------------------------------------
 */
import { readFileSync, existsSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { recentSales } from '../lib/backlog-sales.mjs';
import { describePriority } from '../lib/backlog-priority.mjs';
import { todayJst } from '../lib/jst-date.mjs';
import { parseBacklog, findOrphanHeadings, pickTasks } from '../lib/backlog-lib.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';

const BACKLOG = join(ROOT, '.claude/todo/backlog.md');

const argv = process.argv.slice(2);
const JSON_OUT = argv.includes('--json');
const numArg = (flag, dflt) => {
  const i = argv.indexOf(flag);
  if (i < 0) return dflt;
  const v = Number(argv[i + 1]);
  return Number.isFinite(v) ? v : dflt;
};
const limit = numArg('--limit', 2);
const classifyLimit = numArg('--classify', 2);

if (!existsSync(BACKLOG)) {
  console.error(`✗ 検査不成立: ${BACKLOG} が無い`);
  process.exit(2);
}

const text = readFileSync(BACKLOG, 'utf8');
const cards = parseBacklog(text);
const orphans = findOrphanHeadings(text);

// 走査対象が取れていないなら故障として落とす（0 件を緑にしない）
if (!cards.length) {
  console.error('✗ 検査不成立: backlog からカードを 1 件も抽出できなかった（パース契約の破損を疑う）');
  process.exit(2);
}

const today = todayJst();
const r = pickTasks(cards, { limit, classifyLimit, today, sold: recentSales(today), month: today.slice(0, 7) });

// 5 バケットが総数を分割していないなら、どこかのカードが数え漏れ／二重計上されている。
// 「実行可能 N 件」を信じて回す運用なので、合計が合わない状態を緑にしない（§9）。
if (!r.partitionOk) {
  console.error(
    `✗ 検査不成立: バケットが総数を分割していない` +
      `（実行可能 ${r.runnableTotal} + 判断待ち ${r.holdTotal} + 進行中 ${r.wipTotal} + 開始前 ${r.laterTotal} + 待ち ${r.waitingTotal} ≠ ${cards.length}）`,
  );
  process.exit(2);
}

const tierCount = cards.reduce((a, c) => ((a[c.tier] = (a[c.tier] ?? 0) + 1), a), {});
const payload = {
  scanned: { cards: cards.length, tier: tierCount, orphanHeadings: orphans.length },
  runnableTotal: r.runnableTotal,
  holdTotal: r.holdTotal,
  wipTotal: r.wipTotal,
  wipLimit: r.wipLimit,
  waitingTotal: r.waitingTotal,
  waiting: r.waiting.map(({ id, wait, resume, due, title }) => ({ id, wait, resume, due, title })),
  laterTotal: r.laterTotal,
  later: r.later.map(({ id, when, due, title }) => ({ id, when, due, title })),
  wip: r.wip.map((c) => ({ id: c.id, when: c.when, due: c.due, line: c.line, tier: c.tier, kind: c.kind, title: c.title })),
  order: r.order,
  kindCount: r.kindCount,
  kindMissingTotal: r.kindMissingTotal,
  needsTagTotal: r.needsTagTotal,
  run: r.run.map((c) => ({ id: c.id, priority: c.priority, when: c.when, due: c.due, line: c.line, tier: c.tier, kind: c.kind, title: c.title, category: c.category, verify: c.verify, codex: c.codex })),
  classify: r.classify.map((c) => ({ id: c.id, when: c.when, due: c.due, line: c.line, tier: c.tier, kind: c.kind, title: c.title, category: c.category, missing: c.missing })),
  defects: r.defects.map((c) => ({ id: c.id, when: c.when, due: c.due, line: c.line, tier: c.tier, title: c.title })),
  sunkDefects: r.sunkDefects.map((c) => ({ id: c.id, when: c.when, due: c.due, line: c.line, tier: c.tier, title: c.title })),
  orphans,
};

if (JSON_OUT) {
  writeSync(1, JSON.stringify(payload, null, 2) + '\n');
  process.exit(0);
}

const t = payload.scanned.tier;
console.log(`[backlog-sweep-pick] カード ${cards.length} 件を走査（🔴${t.high ?? 0} 🟡${t.mid ?? 0} 🟢${t.low ?? 0} 🟣${t.hold ?? 0}）`);
console.log(`  実行候補 ${r.runnableTotal} / 判断待ち ${r.holdTotal} / 進行中(除外) ${r.wipTotal} / 開始前 ${r.laterTotal} / 条件待ち ${r.waitingTotal}`);
console.log(`  内訳の恒等式: ${r.runnableTotal} + ${r.holdTotal} + ${r.wipTotal} + ${r.laterTotal} + ${r.waitingTotal} = ${cards.length} ✓`);
if (r.wipTotal >= r.wipLimit) console.log('進行中の上限に達したため新規着手を停止');
if (r.wipTotal) {
  console.log(`  進行中（自動選定から除外・要確認）:`);
  for (const c of r.wip) console.log(`    - ${c.id} L${c.line} [${c.tier}] ${c.title}`);
}

if (r.kindMissingTotal) {
  console.log(`  種類 未付与 ${r.kindMissingTotal} 件（内訳: ${Object.entries(r.kindCount).map(([k, v]) => `${k}:${v}`).join(' ')}）`);
}
if (r.sunkDefects.length) {
  console.log(`\n⚠ 不具合 ${r.defects.length} 件のうち ${r.sunkDefects.length} 件が 🟢/🟣 にある（tier が緊急度を表していない）`);
  for (const c of r.sunkDefects) console.log(`  ${c.id} L${c.line} [${c.tier}] ${c.title}`);
}

if (r.run.length) {
  console.log(`\n▼ 実行候補 ${r.run.length} 件（緊急不具合 → 期限7日以内 → 収益寄与と工数の比）`);
  for (const c of r.run) console.log(`  ${c.id} L${c.line} [${c.tier}]${c.kind ? `[${c.kind}]` : ''} ${c.title}　${describePriority(c.priority)}${c.verify ? `  → 検証: ${c.verify}` : ''}`);
} else if (r.runnableTotal === 0 && (r.holdTotal > 0 || r.wipTotal > 0 || r.laterTotal > 0 || r.waitingTotal > 0)) {
  console.log(`\n▼ 実行候補なし — ただし backlog は空ではない（判断待ち ${r.holdTotal} / 進行中 ${r.wipTotal} / 開始前 ${r.laterTotal} / 条件待ち ${r.waitingTotal}）。`);
}

if (r.classify.length) {
  console.log(`\n▼ 分類待ち ${r.classify.length} / ${r.needsTagTotal} 件（欠けている token を付ける）`);
  for (const c of r.classify) console.log(`  ${c.id} L${c.line} [${c.tier}] ${c.title}  → 欠: ${c.missing.join('・')}`);
}

if (orphans.length) {
  console.log(`\n⚠ tier セクション外の ### が ${orphans.length} 件（パーサーが捨てる＝admin にも sweep にも見えない）`);
  for (const o of orphans.slice(0, 5)) console.log(`  L${o.line} ${o.title}`);
}

if (!r.runnableTotal && !r.needsTagTotal) {
  console.log('\n✓ 選定対象なし（実行可能・分類待ちとも 0 件）');
}
