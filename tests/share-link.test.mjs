import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildShareUrl, citationText, readShareParams, sectionUrl, shareSections } from '../src/lib/share-link.mjs';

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

test('見出しへのリンクは正規 URL と見出しだけで、日本語の見出しも貼り付けられる', () => {
  assert.equal(sectionUrl('https://example.test/a', 'no12'), 'https://example.test/a#no12');
  assert.equal(sectionUrl('https://example.test/a', '基礎地盤'), 'https://example.test/a#%E5%9F%BA%E7%A4%8E%E5%9C%B0%E7%9B%A4');
  assert.match(citationText({ title: 'x', url: 'https://example.test/a', checkedOn: '2026-12-26', sources: [], dateLabel: '更新' }), /2026-12-26更新/);
});

test('記事は表のある見出しだけ、過去問は全部の見出しを出す。同じ題名が 2 回あっても取り違えない', () => {
  const headings = [{ id: 'a', text: '手順' }, { id: 'b', text: '比較' }, { id: 'a-2', text: '手順' }];
  const body = '前文\n\n## 手順\n文\n\n## 比較\n\n| x | y |\n|---|---|\n| 1 | 2 |\n\n### 手順\n\n| x |\n|---|\n| 1 |\n';
  assert.deepEqual(shareSections(body, headings, false).map((s) => s.id), ['b', 'a-2']);
  assert.equal(shareSections(body, headings, true).length, 3);
  assert.deepEqual(shareSections('## 手順\n文だけ', headings, false), []);
});
