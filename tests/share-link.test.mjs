import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildShareUrl, citationText, readShareParams } from '../src/lib/share-link.mjs';

const schema = {
  type: { type: 'enum', values: ['civil', 'surveyor'] },
  years: { type: 'number', min: 0, max: 60 },
  specific: { type: 'flag' },
  done: { type: 'list', values: ['a', 'b', 'c'] },
};

test('共有リンクは schema の条件だけを載せ、氏名などの自由入力を落とす', () => {
  const url = buildShareUrl('https://example.test/tools/x', { type: 'civil', years: '3', specific: true, done: ['c', 'a'], name: '山田', memo: 'x' }, schema);
  assert.equal(url, 'https://example.test/tools/x?type=civil&years=3&specific=1&done=a.c');
});

test('範囲外・未知の値は読み捨てる', () => {
  assert.deepEqual(readShareParams('?type=<script>&years=999&specific=yes&done=z&utm_source=x', schema), {});
  assert.deepEqual(readShareParams('?type=surveyor&years=0&done=b.z', schema), { type: 'surveyor', years: 0, done: ['b'] });
});

test('条件が無ければ正規 URL のまま。引用文は出典を含む', () => {
  assert.equal(buildShareUrl('https://example.test/a', { years: '' }, schema), 'https://example.test/a');
  const text = citationText({ title: '確認票', url: 'https://example.test/a', checkedOn: '2026-12-26', sources: [{ label: '公式', href: 'https://example.test/s' }] });
  assert.match(text, /出典: 公式 https:\/\/example\.test\/s/);
});
