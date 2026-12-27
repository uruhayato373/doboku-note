import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTsModule } from './lib/load-ts.mjs';

const { examYearInQuery, expandAbbreviations } = await loadTsModule('src/lib/search/query-alias.ts');

test('等級と分野だけの略し方を資格名に直し、ほかの語は残す', () => {
  assert.match(expandAbbreviations('1土木'), /^1級土木施工管理技士$/);
  assert.equal(expandAbbreviations('一級土木'), expandAbbreviations('1土木'));
  assert.match(expandAbbreviations('2舗装 過去問'), /^2級.*舗装.* 過去問$/);
  assert.notEqual(expandAbbreviations('1管'), '1管');
});

test('1 つに決められない語・途中に含む語は触らない', () => {
  for (const q of ['技士', '主任', '診断士', '1級土木施工管理技士', '土木', '3土木', '1土木工事', '', '総監']) assert.equal(expandAbbreviations(q), q);
});

test('年度の書き方を過去問のページの印にそろえ、年度でない語は拾わない', () => {
  for (const [q, want] of [['行政書士 過去問 令和6年度', 'R6'], ['令和元年', 'R1'], ['平成30年度 土木', 'H30'], ['技術士 R7', 'R7'], ['h30 過去問', 'H30'], ['土木', null], ['RC造', null], ['H形鋼 12', null], ['3年', null]]) assert.equal(examYearInQuery(q), want);
});
