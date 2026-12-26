import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { REPO_ROOT as ROOT } from '../scripts/lib/repository-paths.mjs';

const SCRIPT = join(ROOT, 'scripts/checks/check-unpublished-links.mjs');

/** 一時の content/site を作って検査する */
function run(files) {
  const dir = mkdtempSync(join(tmpdir(), 'unpublished-links-'));
  try {
    for (const [rel, [published, body]] of Object.entries(files)) {
      const file = join(dir, rel, 'article.mdx');
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, `---\npublished: ${published}\n---\n\n${body}\n`);
    }
    return spawnSync('node', [SCRIPT, '--content', dir], { cwd: ROOT, encoding: 'utf8' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('公開記事どうしのリンクと、非公開の記事が書いたリンクは通す', () => {
  const r = run({
    'civil-practice/a': [true, '[b](/practice/b#x)'],
    'civil-practice/b': [true, '本文'],
    'civil-practice/draft': [false, '[自分](/practice/draft)'],
  });
  assert.equal(r.status, 0, r.stderr);
});

test('公開記事から非公開の記事へのリンクは、書き方を問わず止める', () => {
  const r = run({
    'civil-practice/a': [true, [
      '[1](/practice/draft)',
      '[2](/docs/civil-practice-draft)',
      '<SeeAlso href="/laws/draft-act" />',
      '<RelatedKeywords items={[{ label: "x", slug: "civil-practice-draft" }]} />',
    ].join('\n\n')],
    'civil-practice/draft': [false, '本文'],
    'laws/draft-act': [false, '本文'],
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /4 件/);
});

test('公開記事かリンクが 0 件なら検査不成立', () => {
  assert.equal(run({}).status, 2);
  assert.equal(run({ 'civil-practice/a': [true, 'リンクなし'] }).status, 2);
});
