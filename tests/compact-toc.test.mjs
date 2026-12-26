/** compact-toc.test.mjs — 追従ブロックの目次が、どこを読んでいても同じ行数で、現在地を必ず含むことを固定する（行数が変わると下の広告の枠が動く） */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COMPACT_ROWS, compactToc } from '../src/lib/compact-toc.mjs';

const page = (...childCounts) => childCounts.map((n, i) => ({ heading: { id: `h${i}` }, children: Array.from({ length: n }, (_, c) => ({ id: `h${i}-${c}` })) }));
const idsOf = (groups) => groups.flatMap((g) => [g.heading.id, ...g.children.map((c) => c.id)]);

test('5 行以上あるページは、どの見出しにいても 5 行で、現在地と章の見出しを含む', () => {
  for (const groups of [page(0, 0, 0, 0, 0, 0, 0), page(9, 0, 3, 12), page(20), page(1, 1, 1, 1)]) {
    for (const id of ['', ...idsOf(groups)]) {
      const { groups: shown, rows } = compactToc(groups, id);
      const ids = idsOf(shown);
      if (idsOf(groups).length >= COMPACT_ROWS && groups.length >= COMPACT_ROWS) assert.equal(ids.length, COMPACT_ROWS);
      assert.ok(ids.length <= rows, `${id}: ${ids.length} 行 > 確保 ${rows} 行`);
      assert.equal(new Set(ids).size, ids.length, '重複なし');
      if (id) assert.ok(ids.includes(id), `${id} が出ていない`);
      if (id.includes('-')) assert.ok(ids.includes(id.split('-')[0]));
    }
  }
});

test('見出しが少ないページは、取りうる最大の行数を返して高さを確保する', () => {
  assert.equal(compactToc(page(0, 2), 'h0').rows, 4);
  assert.equal(idsOf(compactToc(page(0, 2), 'h0').groups).length, 2);
  assert.deepEqual(compactToc([], ''), { groups: [], rows: 0 });
});
