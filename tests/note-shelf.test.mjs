import test from 'node:test';
import assert from 'node:assert/strict';
import { noteShelf } from '../scripts/ops/note-shelf.mjs';

const base = 'https://note.com/example/';
const items = ['n1','n2','n3','n4','n5'].map((noteId,i) => ({ noteId, noteUrl:base+'n/'+noteId, pricing:i===4?'free':'paid' }));
const catalog = ['n/n1','n/n3','m/m1','m/m2'].map((part,i) => ({ published:true, noteUrl:base+part, shelvedAt:i===1?'2026-11-30':null, retiredAt:i===3?'2026-11-30':null }));
const magazines = [{key:'m1', notes:[{key:'n1'},{key:'n2'}]}, {key:'m2', notes:[{key:'n4'}]}];

test('単品優先で重複を除き、無料を除外。非掲載と終了の収録先は個別に確認', () => {
  const r = noteShelf(catalog, items, magazines);
  assert.deepEqual([r.paid,r.direct,r.via,r.inspected], [4,1,1,1]);
  assert.deepEqual(r.missing.map(i => i.url), items.slice(2,4).map(i => i.noteUrl));
});

test('空の索引・重複記事・未取得の掲載誌を未掲載と誤判定しない', () => {
  assert.throws(() => noteShelf(catalog, [], magazines));
  assert.throws(() => noteShelf(catalog, items.concat(items[0]), magazines));
  assert.throws(() => noteShelf(catalog, items, []));
});
