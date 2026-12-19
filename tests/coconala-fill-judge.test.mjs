/**
 * coconala-fill-judge.test.mjs — 充填の「欄が見つからない」を成功にしない判定（DN-0894）。ブラウザは使わない。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { judgeFillResult } from '../scripts/lib/coconala-fill-judge.mjs';

test('旧画面向けの「selector 不在」は dry-run でも失敗で、欄の名前を残す', () => {
  const r = judgeFillResult({ log: ['title(末尾ます剥がし): set (10字)', 'body(内容): selector 不在(#ServiceHead)'], warnings: [] });
  assert.equal(r.ok, false);
  assert.deepEqual(r.blocking, ['body(内容): selector 不在(#ServiceHead)']);
});

test('新画面向けの「見つからない」の警告も dry-run で失敗にする。それ以外の警告は dry-run では止めない', () => {
  assert.equal(judgeFillResult({ log: [], warnings: ['body の入力欄が一意に見つからない'] }).ok, false);
  assert.equal(judgeFillResult({ log: ['provisionFormat 未検出'], warnings: [] }).ok, false);
  assert.equal(judgeFillResult({ log: ['body: set'], warnings: ['title が現行フォームの23字上限を超える（30字）'] }).ok, true);
});

test('--commit はどの警告でも止める。何も無ければ通る', () => {
  const r = judgeFillResult({ log: [], warnings: ['title が現行フォームの23字上限を超える（30字）'], commit: true });
  assert.equal(r.ok, false);
  assert.equal(r.blocking.length, 1);
  assert.equal(judgeFillResult({ log: ['body: set', 'お願い: (空・skip)'], warnings: [], commit: true }).ok, true);
  assert.equal(judgeFillResult({ log: ['body: set'], warnings: [] }).ok, true);
});
