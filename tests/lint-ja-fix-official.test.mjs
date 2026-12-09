// lint-ja --fix は過去問の公式問題の逐語を直さない（DN-1419）。
// 2026-12-08: 技術士一次 5 部門の取り込みで全文に `npx textlint --fix` を当て、prh が問題文の
// 「組み合わせ」「か所」を「組合せ」「箇所」へ書き換えていた。解説（<details> の中）は従来どおり直す。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { restoreOfficialText } from '../scripts/lib/official-question-text.mjs';
import { REPO_ROOT as ROOT } from '../scripts/lib/repository-paths.mjs';

const page = [
  '---',
  'title: t',
  'officialQuestions: true',
  '---',
  '',
  '## Ⅲ-1',
  '',
  '次の組み合わせのうち、2か所が正しいものはどれか。',
  '',
  '1. 組み合わせA',
  '2. 組み合わせB',
  '',
  '<details>',
  '<summary>解答・解説</summary>',
  '',
  '解説の組み合わせは表記をそろえる。',
  '',
  '</details>',
  '',
].join('\n');

test('restoreOfficialText: 問題文と選択肢は修正前に戻し、解説の修正は残す', () => {
  const fixed = page.replaceAll('組み合わせ', '組合せ').replaceAll('か所', '箇所');
  const out = restoreOfficialText(page, fixed);
  assert.match(out, /次の組み合わせのうち、2か所が正しい/);
  assert.match(out, /^1\. 組み合わせA$/m);
  assert.match(out, /解説の組合せは表記をそろえる/);
});

test('restoreOfficialText: 印の無いページは修正をそのまま採り、行数が変われば null', () => {
  const plain = page.replace('officialQuestions: true\n', '');
  assert.equal(restoreOfficialText(plain, plain.replaceAll('組み合わせ', '組合せ')), plain.replaceAll('組み合わせ', '組合せ'));
  assert.equal(restoreOfficialText(page, page + '\nextra'), null);
});

test('lint-ja --fix --files は問題文を変えず、解説だけ prh で直す', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lint-ja-fix-test-'));
  try {
    const file = join(dir, 'article.mdx');
    writeFileSync(file, page);
    const r = spawnSync(process.execPath, [join(ROOT, 'scripts/checks/lint-ja.mjs'), '--fix', '--files', file], { cwd: ROOT, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const out = readFileSync(file, 'utf8');
    assert.match(out, /次の組み合わせのうち、2か所が正しい/);
    assert.match(out, /^2\. 組み合わせB$/m);
    assert.match(out, /解説の組合せは表記をそろえる/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
