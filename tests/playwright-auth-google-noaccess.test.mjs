import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyAuthSnapshot } from '../scripts/lib/playwright-auth-adapters.mjs';

const adapter = {
  supported: true,
  expectedMarkers: ['doboku-note.com'],
  expiredPattern: /\/search-console\/about/i,
  noAccessUrlPattern: /\/search-console\/not-verified/i,
  noAccessTextPattern: /アクセス権がありません/,
};

test('GSC not-verified は property 文字があっても authenticated にしない', () => {
  const r = classifyAuthSnapshot(adapter, {
    url: 'https://search.google.com/search-console/not-verified?resource_id=sc-domain%3Adoboku-note.com',
    title: '', text: 'doboku-note.com',
  });
  assert.equal(r.status, 'expired');
});

test('本文のアクセス権なし表示でも authenticated にしない', () => {
  const r = classifyAuthSnapshot(adapter, {
    url: 'https://search.google.com/search-console?resource_id=x', title: '',
    text: 'doboku-note.com このプロパティへのアクセス権がありません',
  });
  assert.equal(r.status, 'expired');
});

test('権限ありは authenticated', () => {
  const r = classifyAuthSnapshot(adapter, {
    url: 'https://search.google.com/search-console?resource_id=doboku-note.com', title: '', text: '概要',
  });
  assert.equal(r.status, 'authenticated');
});
