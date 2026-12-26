// 提出前の点検（O2）。守りたい事故: 受付できない・期限外・不足のまま出品ページへ進ませる。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toDataUrl } from './lib/load-ts.mjs';

const { checksFor, tensakuNext } = await import(toDataUrl('src/lib/tensaku-precheck.ts'));

for (const kind of ['single', 'monthly']) {
  test(`${kind}: 通常・不足・満枠・期限外`, () => {
    const all = checksFor(kind);
    const at = (over) => tensakuNext({ kind, timing: 'normal', open: true, done: all, ...over });
    assert.equal(at({}).kind, 'ready');
    assert.deepEqual(at({ done: all.slice(1) }), { kind: 'missing', missing: [all[0]] });
    assert.equal(at({ open: false }).kind, 'full');
    assert.equal(at({ timing: 'late' }).kind, 'late');
    assert.equal(at({ timing: 'rush', done: [] }).kind, 'rush');
  });
}

test('単発と月額で確認項目が変わる', () => {
  assert.notDeepEqual(checksFor('single'), checksFor('monthly'));
});
