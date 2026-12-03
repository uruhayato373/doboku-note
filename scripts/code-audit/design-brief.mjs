/**
 * design-brief.mjs — /code-audit --lens design の brief を作る（トークン 0 の機械の材料）。
 *
 * Codex に全体を読ませる前に、機械で数えられるものを先に渡す:
 *   - モジュール間の依存の数と、モジュールごとの安定度（Ca＝被依存・Ce＝依存・I＝Ce/(Ca+Ce)。0 が安定）
 *   - 安定依存の原則の違反候補（不安定なモジュールが、より不安定なモジュールに依存している辺）
 *   - コンポーネントのうち I/O やデータの読み込みを直接持つもの（表示専用であるべき層の候補）
 *   - ドメイン（lib）のうち I/O を直接持つもの
 * 判断（理想形との差・成熟度）は Codex が行い、ここでは数えるだけ。
 */
import { buildImportGraph } from '../lib/import-graph.mjs';
import { ARCH_ROOTS, DESIGN_AREAS, LAYER_RULES, moduleOf } from '../lib/architecture-rules.mjs';

const IO = /from\s*['"](node:)?(fs|fs\/promises|child_process|https?|net)['"]|process\.env\.|execFileSync|spawnSync|readFileSync|writeFileSync/;
const DATA_LOADER = /@\/lib\/(docs|content-routes|note-magazines|products?)['"]|getAllDocsMeta|getDocsMetaByCategory|getDoc\(/;

/** モジュール間の依存と安定度 */
export function moduleStats(edges) {
  const pair = new Map();
  const ca = new Map();
  const ce = new Map();
  const mods = new Set();
  for (const e of edges) {
    if (e.typeOnly) continue;
    const a = moduleOf(e.from);
    const b = moduleOf(e.to);
    mods.add(a); mods.add(b);
    if (a === b) continue;
    const k = `${a} → ${b}`;
    if (!pair.has(k)) {
      ce.set(a, (ce.get(a) ?? 0) + 1);
      ca.set(b, (ca.get(b) ?? 0) + 1);
    }
    pair.set(k, (pair.get(k) ?? 0) + 1);
  }
  const inst = (m) => {
    const o = ce.get(m) ?? 0;
    const i = ca.get(m) ?? 0;
    return o + i ? o / (o + i) : 0;
  };
  const modules = [...mods].map((m) => ({ module: m, ca: ca.get(m) ?? 0, ce: ce.get(m) ?? 0, instability: Number(inst(m).toFixed(2)) }))
    .sort((x, y) => y.ca + y.ce - (x.ca + x.ce));
  // 安定依存の原則: 依存先は依存元より安定（I が小さい）であるべき。差が 0.2 を超える逆向きを候補にする
  const sdpViolations = [...pair.entries()].map(([k, n]) => {
    const [a, b] = k.split(' → ');
    return { edge: k, imports: n, from: inst(a), to: inst(b) };
  }).filter((x) => x.to - x.from > 0.2).sort((x, y) => y.to - y.from - (x.to - x.from));
  return { modules, pairs: [...pair.entries()].sort((x, y) => y[1] - x[1]), sdpViolations };
}

/** 3 つの観点の brief を作る。戻り値は { area: markdown } */
export function buildDesignBriefs(root, knownKeys) {
  const { files, sources, edges } = buildImportGraph(root, ARCH_ROOTS);
  const stats = moduleStats(edges);
  const ioIn = (prefixes) => files.filter((f) => prefixes.some((p) => f.startsWith(`${p}/`)) && IO.test(sources.get(f) ?? ''));
  const loaderIn = (prefixes) => files.filter((f) => prefixes.some((p) => f.startsWith(`${p}/`)) && DATA_LOADER.test(sources.get(f) ?? ''));
  const table = (rows) => ['| モジュール | Ca（被依存） | Ce（依存） | I |', '|---|---|---|---|', ...rows.map((r) => `| ${r.module} | ${r.ca} | ${r.ce} | ${r.instability} |`)];
  const head = (area, def) => [
    `# 設計監査 brief: ${area}（${def.principle}）`,
    '',
    `- 対象: ${def.dirs.join('、')}（読むのは対象の全体。下の機械の数字は出発点で、結論ではない）`,
    '',
    '## 理想形（この物差しで成熟度 0〜3 を付ける）',
    ...def.ideal.map((x, i) => `${i + 1}. ${x}`),
    '',
    '## 層のルール（機械で止めているもの。違反の再報告は不要）',
    ...LAYER_RULES.map((r) => `- ${r.id}: ${r.why}`),
    '',
    '## 機械検査の既知分（層の違反・巨大ファイル・重複。再報告しない）',
    ...knownKeys.filter((k) => def.dirs.some((d) => k.includes(`${d}/`))).slice(0, 60).map((k) => `- ${k}`),
    '',
  ];
  const inDirs = (def) => (m) => def.dirs.some((d) => m.module === d || m.module.startsWith(`${d}/`));

  const out = {};
  const a = DESIGN_AREAS.atomic;
  out.atomic = [
    ...head('atomic', a),
    '## コンポーネントのモジュールと依存',
    ...table(stats.modules.filter(inDirs(a))),
    '',
    '## データの読み込みを直接持つコンポーネント（表示専用であるべき層の候補）',
    ...loaderIn(a.dirs).map((f) => `- ${f}`),
    '',
    '## I/O を直接持つコンポーネント',
    ...(ioIn(a.dirs).map((f) => `- ${f}`)),
    '',
  ].join('\n');

  const d = DESIGN_AREAS.domain;
  out.domain = [
    ...head('domain', d),
    '## ドメイン層（lib）のモジュールと依存',
    ...table(stats.modules.filter(inDirs(d))),
    '',
    `## I/O を直接持つ lib のファイル（${ioIn(d.dirs).length} 件。ドメインの規則と I/O が混ざっている候補）`,
    ...ioIn(d.dirs).slice(0, 120).map((f) => `- ${f}`),
    '',
  ].join('\n');

  const p = DESIGN_AREAS.dependency;
  out.dependency = [
    ...head('dependency', p),
    '## モジュールの安定度（I が 0 に近いほど安定。依存の多い順）',
    ...table(stats.modules.slice(0, 60)),
    '',
    '## 安定依存の原則の違反候補（依存先の方が不安定な辺。差の大きい順）',
    ...stats.sdpViolations.slice(0, 40).map((x) => `- ${x.edge}（import ${x.imports}・I ${x.from.toFixed(2)} → ${x.to.toFixed(2)}）`),
    '',
    '## モジュール間の依存（多い順・上位 60）',
    ...stats.pairs.slice(0, 60).map(([k, n]) => `- ${k}: ${n}`),
    '',
  ].join('\n');
  return { briefs: out, scanned: { files: files.length, edges: edges.length } };
}
