import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toDataUrl } from './lib/load-ts.mjs';

test('DN-1363: 2級の平成の学科年度は「学科」と出し、スマホの見出しに「問題」を付けない', async () => {
  const { buildPastExamNavData } = await import(toDataUrl('src/lib/past-exam-nav.ts', new Map()));
  const doc = (slug) => ({ slug, category: 'civil-construction-2', group: 'primary', tags: [] });
  const d = buildPastExamNavData('civil-construction-2', [doc('primary-h26'), doc('primary-r06-zenki'), doc('primary-r06-kouki')]);
  assert.equal(d.col1Title, '前期');
  assert.equal(d.col2Title, '後期');
  const h26 = d.years.find((y) => y.yearCode === 'h26');
  assert.equal(h26.col2?.slug, 'primary-h26');
  assert.equal(h26.col2Label, '学科');
  assert.equal(d.years.find((y) => y.yearCode === 'r06').col2Label, undefined);
});

test('1級と総監のスマホの見出しは従来どおり（問題A・択一式）', async () => {
  const { buildPastExamNavData } = await import(toDataUrl('src/lib/past-exam-nav.ts', new Map()));
  const c1 = buildPastExamNavData('civil-construction-1', [{ slug: 'primary-r07-a', category: 'civil-construction-1', group: 'primary', tags: [] }]);
  assert.deepEqual([c1.col1Title, c1.col2Title], ['問題A', '問題B']);
});
