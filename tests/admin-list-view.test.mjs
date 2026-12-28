import test from 'node:test';
import assert from 'node:assert/strict';
import { ATTENTION, listViews } from '../tools/admin-app/src/lib/list-view.ts';

const VIEWS = [{ id: 'open', label: '公開中' }, { id: 'closed', label: '非公開' }];
const rows = [{ views: ['open'] }, { views: ['open'] }];
const ids = (r) => r.shown.map((v) => `${v.id}:${v.count}`);

test('要対応を判定できる一覧は、0 件でも要対応を先頭に出して最初に開く', () => {
  const r = listViews(rows, VIEWS, true);
  assert.equal(r.current.id, ATTENTION);
  assert.deepEqual(ids(r), ['attention:0', 'open:2', 'all:2']);
});

test('要対応を判定できない一覧は要対応を出さず、中身のある最初の切り替えを開く', () => {
  const r = listViews(rows, [VIEWS[1], VIEWS[0]], false);
  assert.equal(r.current.id, 'open');
  assert.deepEqual(ids(r), ['open:2', 'all:2']);
});

test('指定した切り替えは 0 件でも残し、知らない指定は最初の表示に戻す', () => {
  assert.deepEqual(ids(listViews(rows, VIEWS, true, 'closed')), ['attention:0', 'open:2', 'closed:0', 'all:2']);
  assert.equal(listViews(rows, VIEWS, true, 'magazines').current.id, ATTENTION);
  assert.equal(listViews([], VIEWS, false).current.id, 'all');
});
