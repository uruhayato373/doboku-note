#!/usr/bin/env node
/**
 * check-architecture.mjs — コードの構造の崩れを機械で止めるラチェット（/code-audit の層 1）。
 *
 * 検査 4 種（基準は scripts/lib/architecture-rules.mjs）:
 *   layer     層の向きの違反（例: src/lib → src/components）。キー = 「規則 from → to」
 *   cycle     静的 import の循環（型だけの import と動的 import は除く）。キー = 循環に入るファイルの並び
 *   size      LARGE_FILE_LINES 行を超えるコードファイル。キー = パス
 *   duplicate 空行・コメント・短い行を除いた DUP_WINDOW 行が一致するファイルの組。キー = 「a ⇄ b」
 *
 * baseline（台帳 state.quality-baselines の architecture）にあるキーは既存分として許し、無いキーだけ失敗にする。
 * 件数ではなくキーで比べるので、1 件直して別の 1 件が増えても見逃さない。減ったキーは締め直しを促す。
 *
 * Usage:
 *   node scripts/checks/check-architecture.mjs                 # 検査（新規キーがあれば exit 1）
 *   node scripts/checks/check-architecture.mjs --update-baseline
 *   node scripts/checks/check-architecture.mjs --json          # 全キーを JSON で（/code-audit の prepare が読む）
 *   --root <dir> --baseline <path>                              # テスト用
 *
 * exit: 0 新規なし / 1 新規あり・検査不成立（走査 0 件・baseline なし）
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import { REPO_ROOT } from '../lib/repository-paths.mjs';
import { isCliEntry } from '../lib/cli-run.mjs';
import { datasetPath } from '../lib/datasets.mjs';
import { buildImportGraph, stripComments } from '../lib/import-graph.mjs';
import { ARCH_ROOTS, LAYER_RULES, LARGE_FILE_LINES, DUP_WINDOW, isGeneratedOrData } from '../lib/architecture-rules.mjs';

const CATEGORIES = ['layer', 'cycle', 'size', 'duplicate'];

/** 依存グラフから 4 種のキーを出す（テストからも呼ぶ） */
export function analyze(root, roots = ARCH_ROOTS) {
  const { files, sources, edges } = buildImportGraph(root, roots);
  const keys = { layer: new Set(), cycle: new Set(), size: new Set(), duplicate: new Set() };
  const where = {};

  for (const e of edges) {
    for (const r of LAYER_RULES) {
      if (r.allowDynamic && e.dynamic) continue;
      if (e.typeOnly) continue;
      if (r.from(e.from) && r.to(e.to)) {
        const k = `${r.id} ${e.from} → ${e.to}`;
        keys.layer.add(k);
        where[k] = `${e.from}:${e.line}（${r.why}）`;
      }
    }
  }

  for (const scc of stronglyConnected(files, edges.filter((e) => !e.dynamic && !e.typeOnly))) {
    keys.cycle.add([...scc].sort().join(' ↔ '));
  }

  const windows = new Map();
  for (const [f, src] of sources) {
    if (isGeneratedOrData(f)) continue;
    const lines = src.split('\n');
    if (lines.length > LARGE_FILE_LINES) keys.size.add(f);
    const norm = stripComments(src).split('\n').map((l) => l.trim().replace(/\s+/g, ' ')).filter((l) => l.length >= 8 && !/^import\s/.test(l));
    const seen = new Set();
    for (let i = 0; i + DUP_WINDOW <= norm.length; i++) {
      const h = createHash('sha1').update(norm.slice(i, i + DUP_WINDOW).join('\n')).digest('hex');
      if (seen.has(h)) continue;
      seen.add(h);
      const list = windows.get(h);
      if (list) { if (!list.includes(f)) list.push(f); } else windows.set(h, [f]);
    }
  }
  for (const list of windows.values()) {
    if (list.length < 2) continue;
    const s = [...list].sort();
    for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) keys.duplicate.add(`${s[i]} ⇄ ${s[j]}`);
  }

  return {
    scanned: { files: files.length, edges: edges.length },
    keys: Object.fromEntries(CATEGORIES.map((c) => [c, [...keys[c]].sort()])),
    where,
  };
}

/** Tarjan。2 ファイル以上の強連結成分と自己 import を返す */
function stronglyConnected(nodes, edges) {
  const adj = new Map(nodes.map((n) => [n, []]));
  for (const e of edges) if (adj.has(e.from)) adj.get(e.from).push(e.to);
  let index = 0;
  const idx = new Map(), low = new Map(), onStack = new Set(), stack = [], out = [];
  const visit = (v) => {
    idx.set(v, index); low.set(v, index); index++;
    stack.push(v); onStack.add(v);
    for (const w of adj.get(v) ?? []) {
      if (!idx.has(w)) { visit(w); low.set(v, Math.min(low.get(v), low.get(w))); }
      else if (onStack.has(w)) low.set(v, Math.min(low.get(v), idx.get(w)));
    }
    if (low.get(v) === idx.get(v)) {
      const comp = [];
      let w;
      do { w = stack.pop(); onStack.delete(w); comp.push(w); } while (w !== v);
      if (comp.length > 1 || (adj.get(v) ?? []).includes(v)) out.push(comp);
    }
  };
  for (const n of nodes) if (!idx.has(n)) visit(n);
  return out;
}

/** baseline と比べる（テストからも呼ぶ） */
export function compare(now, base) {
  const added = {}, removed = {};
  for (const c of CATEGORIES) {
    const b = new Set(base[c] ?? []);
    const n = new Set(now[c] ?? []);
    added[c] = [...n].filter((k) => !b.has(k));
    removed[c] = [...b].filter((k) => !n.has(k));
  }
  return { added, removed, ok: CATEGORIES.every((c) => added[c].length === 0) };
}

function main(argv) {
  const arg = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
  const root = arg('--root') ?? REPO_ROOT;
  const baselinePath = arg('--baseline') ?? join(REPO_ROOT, datasetPath('state.quality-baselines', { name: 'architecture' }));
  const res = analyze(root);

  if (argv.includes('--json')) {
    console.log(JSON.stringify(res, null, 2));
    return res.scanned.files ? 0 : 1;
  }
  console.log(`[check-architecture] ${res.scanned.files} ファイル / import ${res.scanned.edges} 件を実検査`);
  if (!res.scanned.files || !res.scanned.edges) {
    console.error('[check-architecture] 検査不成立: 走査対象か import が 0 件（「違反なし」ではない）');
    return 1;
  }

  if (argv.includes('--update-baseline')) {
    mkdirSync(dirname(baselinePath), { recursive: true });
    writeFileSync(baselinePath, JSON.stringify({
      _doc: '構造ラチェットの baseline（既存の違反のキー）。新しいキーだけ CI で止め、既存分は /code-audit で減らす。更新: node scripts/checks/check-architecture.mjs --update-baseline',
      keys: res.keys,
    }, null, 2) + '\n');
    for (const c of CATEGORIES) console.log(`  ${c}: ${res.keys[c].length}`);
    console.log('[check-architecture] baseline を更新しました');
    return 0;
  }

  if (!existsSync(baselinePath)) {
    console.error(`[check-architecture] baseline がありません: ${baselinePath}（--update-baseline で作成）`);
    return 1;
  }
  const base = JSON.parse(readFileSync(baselinePath, 'utf8')).keys ?? {};
  const { added, removed, ok } = compare(res.keys, base);
  for (const c of CATEGORIES) console.log(`  ${c}: ${res.keys[c].length}（baseline ${(base[c] ?? []).length}・新規 ${added[c].length}）`);

  const gone = CATEGORIES.flatMap((c) => removed[c]);
  if (gone.length) console.log(`\n[check-architecture] 解消を確認: ${gone.length} 件 → --update-baseline で締め直す`);

  if (!ok) {
    console.error('\n[check-architecture] FAIL: 新しい構造の崩れがあります');
    for (const c of CATEGORIES) for (const k of added[c]) console.error(`  [${c}] ${res.where[k] ?? k}`);
    console.error('\n  直すのが基本。意図した例外なら理由をコミットに書いて --update-baseline（基準: scripts/lib/architecture-rules.mjs）');
    return 1;
  }
  console.log('[check-architecture] ✓ 新しい構造の崩れはありません');
  return 0;
}

if (isCliEntry(import.meta.url)) process.exit(main(process.argv.slice(2)));
