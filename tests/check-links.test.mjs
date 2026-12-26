import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REPO_ROOT as ROOT } from '../scripts/lib/repository-paths.mjs';

const SCRIPT = join(ROOT, 'scripts/check-mdx/rules/links/check-links.mjs');

/** 一時の記事 1 本を検査して、指摘を返す */
function findingsFor(body) {
  const dir = mkdtempSync(join(tmpdir(), 'check-links-'));
  try {
    const file = join(dir, 'article.md');
    writeFileSync(file, body);
    const { stdout } = spawnSync('node', [SCRIPT, '--file', file, '--json'], { cwd: ROOT, encoding: 'utf8' });
    return JSON.parse(stdout).findings;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('公開 URL の表に無い記事の URL は、対象外にせずリンク切れにする', () => {
  const found = findingsFor([
    '[誤](/exam/surveyor/gozen/r08#no10)',
    '[正](/exam/surveyor/past-exams/gozen-r08#no10)',
    '[資格の入口](/exam/surveyor)',
    '<SeeAlso href="/exam/surveyor/gogo/r07" title="t" reason="r" />',
    '[実務の誤](/practice/no-such-page)',
  ].join('\n\n'));
  assert.deepEqual(found.map((f) => [f.status, f.href]).sort(), [
    ['BROKEN_ROUTE', '/exam/surveyor/gogo/r07'],
    ['BROKEN_ROUTE', '/exam/surveyor/gozen/r08#no10'],
    ['BROKEN_ROUTE', '/practice/no-such-page'],
  ]);
});

test('非公開の記事が書いた未公開ページへのリンクは数えない', () => {
  assert.deepEqual(findingsFor('---\npublished: false\n---\n\n[未公開](/exam/surveyor/gozen/r08)'), []);
});
