import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTsModule } from './lib/load-ts.mjs';

const { expandAbbreviations } = await loadTsModule('src/lib/search/query-alias.ts');

test('等級と分野だけの略し方を資格名に直し、ほかの語は残す', () => {
  assert.match(expandAbbreviations('1土木'), /^1級土木施工管理技士$/);
  assert.equal(expandAbbreviations('一級土木'), expandAbbreviations('1土木'));
  assert.match(expandAbbreviations('2舗装 過去問'), /^2級.*舗装.* 過去問$/);
  assert.notEqual(expandAbbreviations('1管'), '1管');
});

test('1 つに決められない語・途中に含む語は触らない', () => {
  for (const q of ['技士', '主任', '診断士', '1級土木施工管理技士', '土木', '3土木', '1土木工事', '', '総監']) assert.equal(expandAbbreviations(q), q);
});
