import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import yaml from 'js-yaml';
import { REPO_ROOT as ROOT } from '../scripts/lib/repository-paths.mjs';
import { CHECKS, selectsCheck } from '../scripts/ops/quality-audit.mjs';

/**
 * npm ci をしないジョブが node で直接実行するスクリプトは、npm のパッケージを（間接にも）import してはいけない。
 * 2026-10-02 に indexnow-submit.mjs が台帳（scripts/lib/datasets.mjs → zod）を import し、依存ゼロのつもりの
 * indexnow-submit.yml がデプロイのたびに ERR_MODULE_NOT_FOUND で落ちた。
 */
const WORKFLOWS = join(ROOT, '.github', 'workflows');
const BUILTINS = new Set(builtinModules);
const INSTALL = /\bnpm\s+(?:ci|install|i)\b|\bnpm\s+run\s+\S*install/;
const NODE_SCRIPT = /\bnode\s+(?:--\S+\s+)*([\w./-]+\.(?:mjs|cjs|js))\b/g;
const SPECIFIER = /(?:\bimport\s+(?:[^'"`;]*?\s+from\s+)?|\bexport\s+[^'"`;]*?\s+from\s+|\bimport\s*\(\s*|\brequire\s*\(\s*)(['"])([^'"]+)\1/g;

/** シェルのコメント行を除いた run の本文 */
const runText = (step) => String(step.run ?? '').split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');

/** 依存を入れる前に node で実行されるスクリプト（ワークフロー相対ではなくリポジトリ相対） */
function zeroDependencyScripts() {
  const out = [];
  for (const name of readdirSync(WORKFLOWS).filter((n) => /\.ya?ml$/.test(n))) {
    const doc = yaml.load(readFileSync(join(WORKFLOWS, name), 'utf8'));
    for (const [jobId, job] of Object.entries(doc?.jobs ?? {})) {
      for (const step of job.steps ?? []) {
        const text = runText(step);
        if (INSTALL.test(text)) break;
        for (const m of text.matchAll(NODE_SCRIPT)) out.push({ workflow: name, job: jobId, script: m[1].replace(/^\.\//, '') });
      }
    }
  }
  return out;
}

/** ローカルの import をたどり、npm のパッケージに届く経路を返す */
function packageImports(script) {
  const found = [];
  const seen = new Set();
  const visit = (file, via) => {
    if (seen.has(file)) return;
    seen.add(file);
    const source = readFileSync(file, 'utf8');
    for (const m of source.matchAll(SPECIFIER)) {
      const spec = m[2];
      if (spec.startsWith('node:') || BUILTINS.has(spec)) continue;
      if (spec.startsWith('.') || spec.startsWith('/')) {
        const target = resolve(dirname(file), spec);
        if (existsSync(target)) visit(target, [...via, target.slice(ROOT.length + 1)]);
        continue;
      }
      found.push(`${[...via, spec].join(' → ')}`);
    }
  };
  visit(join(ROOT, script), [script]);
  return found;
}

test('npm ci をしないジョブが実行するスクリプトは npm のパッケージを import しない', () => {
  const scripts = zeroDependencyScripts().filter((s) => existsSync(join(ROOT, s.script)));
  assert.ok(scripts.length > 0, '依存ゼロで実行されるスクリプトを 1 本も見つけられなかった（検査不成立）');
  const problems = scripts.flatMap((s) => packageImports(s.script).map((p) => `${s.workflow}（${s.job}）: ${p}`));
  assert.deepEqual(problems, []);
});

/**
 * ops-audit.yml は依存を入れずに quality-audit --ops を回す。quality-audit 自身は依存ゼロでも、子プロセスで起動する検査が
 * npm のパッケージを読むと ERR_MODULE_NOT_FOUND で落ち、遅れの警告（赤）に見える。
 * 2026-12-30 に weekly-collect（zod）と note-delivery-due（gray-matter）がこの形の誤報を出した。
 */
test('npm ci をしない日次の運用アラートが起動する検査は npm のパッケージを import しない', () => {
  const { scripts: npmScripts } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  const daily = CHECKS.filter((c) => selectsCheck(c, { ops: true }));
  const targets = daily.map((c) => ({ id: c.id, script: [...String(c.npm ? npmScripts[c.npm] : `node ${(c.cmd ?? []).slice(1).join(' ')}`).matchAll(NODE_SCRIPT)][0]?.[1] }));
  assert.ok(targets.length > 0, '日次の運用アラートが 0 件（検査不成立）');
  assert.deepEqual(targets.filter((t) => !t.script || !existsSync(join(ROOT, t.script))), [], '起動するスクリプトを読み取れない検査がある（検査不成立）');
  assert.deepEqual(targets.flatMap((t) => packageImports(t.script).map((p) => `${t.id}: ${p}`)), []);
});
