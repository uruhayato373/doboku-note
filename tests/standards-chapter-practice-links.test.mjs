import process from 'node:process';
import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

test('章に指定した実務の記事は、実在して公開中のものだけが先頭に出る（未公開の間は出ない）', () => {
  const rows = JSON.parse(execFileSync(process.execPath, ['--conditions', 'react-server', '--import', 'tsx', '--input-type=module', '-e', `
    const { getAllDocsMeta } = await import('./src/lib/docs.ts');
    const { getStandardChapter } = await import('./src/lib/standards-articles.ts');
    const { getStandardChapterRelatedDocs } = await import('./src/lib/standards-discovery.ts');
    const pinned = ['civil-practice-construction-system-ledger-entries', 'civil-practice-construction-system-diagram', 'civil-practice-worker-roster-entries'];
    const { document, chapter } = getStandardChapter('kanto', 'manual', '2-1');
    const before = getStandardChapterRelatedDocs(document, chapter).practice.map(d => d.slug);
    const live = getAllDocsMeta().filter(d => pinned.includes(d.slug)).map(d => d.slug);
    process.stdout.write(JSON.stringify({ pinned, live, before }));
  `], { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 }));
  for (const slug of rows.pinned) {
    const file = path.join(REPO_ROOT, 'content/site/civil-practice', slug.replace('civil-practice-', ''), 'article.mdx');
    assert.ok(existsSync(file), `指定した記事が実在する: ${slug}`);
  }
  assert.ok(rows.before.length > 0);
  assert.deepEqual(rows.before.filter(slug => rows.pinned.includes(slug)), rows.pinned.filter(slug => rows.live.includes(slug)));
  assert.deepEqual(rows.before.slice(0, rows.live.length), rows.pinned.filter(slug => rows.live.includes(slug)));
});
