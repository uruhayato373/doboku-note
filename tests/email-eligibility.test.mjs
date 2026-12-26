import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { eligibleRecipients } from '../scripts/lib/email-eligibility.mjs';

const c = (email, over = {}) => ({ email, list: 'c1-3lessons', confirmed: true, unsubscribed: false, ...over });

test('停止した人・未確認の人・別の一覧に同意した人には送らない', () => {
  assert.equal(eligibleRecipients([c('a@example.com', { unsubscribed: true })], 'c1-3lessons').length, 0);
  assert.equal(eligibleRecipients([c('a@example.com', { confirmed: false }), c('b@example.com', { confirmed: undefined })], 'c1-3lessons').length, 0);
  assert.equal(eligibleRecipients([c('a@example.com', { list: 'pe-r08-bonus' })], 'c1-3lessons').length, 0);
});

test('重複は1件にし、別の一覧で停止した人にも送らない', () => {
  assert.equal(eligibleRecipients([c('a@example.com'), c(' A@example.com')], 'c1-3lessons').length, 1);
  assert.equal(eligibleRecipients([c('a@example.com'), c('A@example.com', { list: 'pe-r08-bonus', unsubscribed: true })], 'c1-3lessons').length, 0);
});

test('3通とも、単独で読めて、停止のリンクと講座の記事への行き先がある', () => {
  const mail = readFileSync(new URL('../content/email/civil-construction-1/study-method-3lessons/emails.md', import.meta.url), 'utf8');
  assert.match(mail, /配信の停止: \{\{ unsubscribe \}\}/);
  assert.deepEqual([...mail.matchAll(/utm_content=(lesson\d)/g)].map((m) => m[1]), ['lesson1', 'lesson2', 'lesson3']);
});
