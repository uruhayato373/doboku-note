// 記事本文のサイト内リンクのクリック（body_link_click・DN-1476）。
// 守りたい事故: 既存の面のクリックを二重に数える／ページ内の移動や外部リンクを数える／送っているのに取得していない。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { URL } from 'node:url';
import { BODY_LINK_CLICK_EVENT, bodyLinkOf } from '../src/lib/body-link.mjs';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

const here = { origin: 'https://doboku-note.com', pathname: '/practice/a' };
const link = (href, { body = true, text = true } = {}) => {
  const url = new URL(href, 'https://doboku-note.com/practice/a');
  return { origin: url.origin, pathname: url.pathname, closest: (sel) => (sel === '.prose-blog' ? body : text) ? {} : null };
};

test('本文の文字リンクとカードを、移動先のパスと置き場所で返す', () => {
  assert.deepEqual(bodyLinkOf(link('/exam/x/primary/materials?a=1#no3'), here), { path: '/exam/x/primary/materials', placement: 'body-text' });
  assert.deepEqual(bodyLinkOf(link('/practice/b/', { text: false }), here), { path: '/practice/b', placement: 'body-card' });
});

test('本文の外・外部サイト・同じページ内の移動は数えない', () => {
  assert.equal(bodyLinkOf(link('/practice/b', { body: false }), here), null);
  assert.equal(bodyLinkOf(link('https://laws.e-gov.go.jp/law/1'), here), null);
  assert.equal(bodyLinkOf(link('#section'), here), null);
  assert.equal(bodyLinkOf(link('/practice/a/'), here), null);
});

test('data-cta の無いリンクだけに送り、週次の取得にも入っている', () => {
  const provider = readFileSync(join(REPO_ROOT, 'src/components/providers/AnalyticsProvider.tsx'), 'utf8');
  assert.match(provider, /if \(!el \|\| !kind\) \{[\s\S]{0,400}BODY_LINK_CLICK_EVENT[\s\S]{0,200}return;\s*\}/);
  const fetcher = readFileSync(join(REPO_ROOT, 'scripts/search/fetch-ga4-cta-clicks.mjs'), 'utf8');
  assert.ok(fetcher.includes(`"${BODY_LINK_CLICK_EVENT}"`));
});
