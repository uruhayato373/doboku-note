/**
 * import-graph.mjs — リポジトリ内のコードの import を読み、ファイル間の依存グラフを作る。
 *
 * 使うところ:
 *   - check-architecture（層の向き・循環参照・巨大ファイル・重複コード）
 *   - check-script-imports（コメント行の除去 stripComments だけ）
 *
 * 解決するのは相対パス（`./` `../`）と `@/` エイリアスだけ。npm パッケージ・`node:` は対象外（knip の領分）。
 * `@/` は tools/admin-app 配下なら admin の src を先に、無ければサイトの src を見る（admin の tsconfig paths と同じ順）。
 */
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname, relative, resolve } from 'node:path';
import { listFiles } from './fs-walk.mjs';

export const CODE_EXT = /\.(mjs|mts|cjs|js|jsx|ts|tsx)$/;
const SKIP_DIR = new Set(['node_modules', '.git', 'out', '.next', 'dist', 'coverage']);

/**
 * コメント行を空行へ潰す（行番号を保つ）。行頭が // * /* の行だけを落とす単純判定。
 * 文字単位の状態機械は正規表現リテラルを文字列と誤認して壊れるため使わない（check-script-imports の経緯）。
 */
export function stripComments(src) {
  return src
    .split('\n')
    .map((l) => {
      const t = l.trimStart();
      return t.startsWith('//') || t.startsWith('*') || t.startsWith('/*') ? '' : l;
    })
    .join('\n');
}

const STATIC_FROM = /(?:^|\s)(import|export)(\s+type)?\s[^;'"]*?from\s*['"]([^'"]+)['"]/g;
const SIDE_EFFECT = /(?:^|\s)import\s*['"]([^'"]+)['"]/g;
const DYNAMIC = /(?:^|[^.\w])import\s*\(\s*['"]([^'"]+)['"]\s*\)/g;

const isLocalSpec = (s) => s.startsWith('.') || s.startsWith('@/');

/**
 * ソースから相対・`@/` の import を取り出す。
 * @returns {{ spec: string, line: number, dynamic: boolean, typeOnly: boolean }[]}
 */
export function extractImports(src) {
  const code = stripComments(src);
  const out = [];
  const lineAt = (i) => code.slice(0, i).split('\n').length;
  for (const m of code.matchAll(STATIC_FROM)) {
    if (isLocalSpec(m[3])) out.push({ spec: m[3], line: lineAt(m.index), dynamic: false, typeOnly: Boolean(m[2]) });
  }
  for (const m of code.matchAll(SIDE_EFFECT)) {
    if (isLocalSpec(m[1])) out.push({ spec: m[1], line: lineAt(m.index), dynamic: false, typeOnly: false });
  }
  for (const m of code.matchAll(DYNAMIC)) {
    if (isLocalSpec(m[1])) out.push({ spec: m[1], line: lineAt(m.index), dynamic: true, typeOnly: false });
  }
  return out;
}

const GUESSES = ['', '.ts', '.tsx', '.mjs', '.mts', '.js', '.jsx', '.cjs', '/index.ts', '/index.tsx', '/index.mjs', '/index.js'];

function firstFile(base) {
  for (const g of GUESSES) {
    const p = base + g;
    if (existsSync(p) && statSync(p).isFile()) return p;
  }
  return null;
}

/**
 * import 先をリポジトリ相対パスに解決する。解決できなければ null。
 * @param {string} root リポジトリの絶対パス
 * @param {string} fromRel import 元（リポジトリ相対）
 * @param {string} spec
 */
export function resolveImport(root, fromRel, spec) {
  let bases;
  if (spec.startsWith('@/')) {
    const rest = spec.slice(2);
    bases = fromRel.startsWith('tools/admin-app/')
      ? [join(root, 'tools/admin-app/src', rest), join(root, 'src', rest)]
      : [join(root, 'src', rest)];
  } else {
    bases = [resolve(root, dirname(fromRel), spec)];
  }
  for (const b of bases) {
    const hit = firstFile(b);
    if (hit) return relative(root, hit).split('\\').join('/');
  }
  return null;
}

/**
 * roots 配下のコードを読み、依存グラフを作る。
 * @param {string} root
 * @param {string[]} roots リポジトリ相対のディレクトリ
 * @returns {{ files: string[], sources: Map<string,string>, edges: { from: string, to: string, line: number, dynamic: boolean, typeOnly: boolean }[] }}
 */
export function buildImportGraph(root, roots) {
  const files = roots.flatMap((r) => listFiles(join(root, r), {
    allowMissing: true,
    skipDir: (_p, name) => SKIP_DIR.has(name) || name.startsWith('.'),
    match: (_p, name) => CODE_EXT.test(name) && !name.endsWith('.d.ts'),
  }).map((p) => relative(root, p).split('\\').join('/')));
  const sources = new Map();
  const edges = [];
  for (const rel of files) {
    let src;
    try { src = readFileSync(join(root, rel), 'utf8'); } catch { continue; }
    sources.set(rel, src);
    for (const imp of extractImports(src)) {
      const to = resolveImport(root, rel, imp.spec);
      if (to) edges.push({ from: rel, to, line: imp.line, dynamic: imp.dynamic, typeOnly: imp.typeOnly });
    }
  }
  return { files, sources, edges };
}
