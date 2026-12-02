import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { toDataUrl } from './lib/load-ts.mjs';

test('DN-1364: 更新日は dateModified を最優先し、OGP・JSON-LD・カードが同じ関数を使う', async () => {
  const d = await import(toDataUrl('src/lib/doc-dates.ts', new Map()));
  const meta = { publishedAt: '2026-04-04', dateModified: '2026-11-28', lastRewrittenAt: '2026-05-01' };
  assert.equal(d.docLatestAt(meta), '2026-11-28');
  assert.equal(d.docModifiedAt({ publishedAt: '2026-04-04' }), undefined, '更新の記録が無ければ公開日で埋めない');
  assert.equal(d.docLatestAt({ publishedAt: '2026-04-04' }), '2026-04-04');
  assert.equal(d.docPublishedAt({ created: '2026-01-02' }), '2026-01-02');
  for (const f of ['src/components/docs/DocPage.tsx', 'src/components/seo/StructuredData.tsx', 'src/components/category/CategorySections.tsx', 'src/app/page.tsx']) {
    const src = readFileSync(f, 'utf8');
    assert.match(src, /@\/lib\/doc-dates/, `${f} は doc-dates を使う`);
    assert.doesNotMatch(src, /\.(updatedAt|lastRewrittenAt)\s*(\|\||\?\?)/, `${f} に日付の優先順位を直書きしない`);
  }
});
