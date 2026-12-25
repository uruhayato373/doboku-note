// tests/coconala-read-back.test.mjs — 出品の編集で、保存後の確認が足りないのに成功と返さない（DN-0894・DN-1142・架空の出品）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { judgeReadBack, isServiceEditUrl } from '../scripts/lib/coconala-read-back.mjs';

const url = 'https://coconala.com/mypage/services/111';
const read = { title: '答案を添削し', catchphrase: 'c', body: '本文', purchaseNote: 'p', faq: [], price: '3,000円', deliveryDays: '3' };
const judge = (over) => judgeReadBack({ url, numericId: '111', fields: { body: '本文' }, read, ...over });

test('同じ出品で、送った欄が正本どおりなら成功。照合していない欄を分けて返す', () => {
  assert.equal(judge({}).ok, true);
  const r = judge({ fields: { body: '本文', category: { a: 1 } } });
  assert.deepEqual([r.ok, r.compared, r.unchecked], [true, ['body'], ['category']]);
});

test('保存のエラーで古い本文が残っていれば失敗', () => {
  const r = judge({ fields: { body: '新しい本文' } });
  assert.equal(r.ok, false);
  assert.equal(r.diffs[0].field, 'body');
});

test('価格・日数だけの更新も読み直して比べる', () => {
  assert.equal(judge({ fields: { priceYen: 3000, deliveryDays: 3 } }).ok, true);
  assert.equal(judge({ fields: { priceYen: 4000 } }).ok, false);
  assert.equal(judge({ fields: { priceYen: 3000 }, read: { ...read, price: null } }).ok, false, '価格の欄を読めない');
});

test('別の出品・ログイン画面・欄が読めない画面・比べた欄 0 を成功にしない', () => {
  assert.equal(judge({ url: 'https://coconala.com/mypage/services/1112' }).ok, false);
  assert.equal(judge({ url: 'https://coconala.com/login' }).ok, false);
  assert.equal(judge({ read: null }).ok, false);
  assert.equal(judge({ read: { title: null, catchphrase: null, body: null, purchaseNote: null, faq: [], price: null, deliveryDays: null } }).ok, false);
  assert.equal(judge({ fields: { category: { a: 1 } } }).ok, false);
});

test('編集画面の URL は番号が全部一致したときだけ対象とみなす', () => {
  const base = 'https://coconala.com/mypage/services/';
  for (const tail of ['123', '123/edit', '123?a=1', '123#x']) assert.equal(isServiceEditUrl(base + tail, '123'), true, tail);
  assert.equal(isServiceEditUrl(base + '123', 123), true);
  for (const [url, id] of [[base + '1234', '123'], [base + '12', '123'], ['https://coconala.com/login', '123'], [base, ''], [base + '123', '.*'], [base + '123', undefined]]) {
    assert.equal(isServiceEditUrl(url, id), false, `${url} ${id}`);
  }
});
