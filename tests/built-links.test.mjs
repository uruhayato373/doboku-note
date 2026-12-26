/** built-links.test.mjs — 書き出した HTML の内部リンク検査: 行き先なし・転送・見出し切れを要修正にし、外部と判定できないものは分けて数える */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { judgeLink, parsePage, redirectMatcher } from '../scripts/lib/built-links.mjs';
import { auditBuiltLinks } from '../scripts/checks/check-built-links.mjs';
import { SITE_ORIGIN } from '../scripts/lib/site-identity.mjs';

test('script の中の文字列はリンクに数えず、実体参照を戻す', () => {
  const r = parsePage('<a class="x" href="/a?x=1&amp;y=2">a</a><h2 id="節">t</h2><script>"<a href=\\"/b\\">" ; var s = \'<a href="/c">\'</script>');
  assert.deepEqual(r.links, ['/a?x=1&y=2']);
  assert.ok(r.ids.has('節'));
});

test('_redirects の固定と動的な指定に当たる', () => {
  const m = redirectMatcher('# c\n/docs/a /exam/a 301\n/docs/x-* /exam/x/:splat 301\n/old/:id /new/:id\n');
  assert.deepEqual(['/docs/a', '/docs/x-foo', '/old/1'].map(m), ['/exam/a', '/exam/x/:splat', '/new/:id']);
  for (const p of ['/docs/b', '/old/1/2', '/exam/a']) assert.equal(m(p), null, p);
});

const site = { origin: SITE_ORIGIN, pages: new Map([['/a', { ids: new Set(['節']) }], ['/', { ids: new Set() }]]), isFile: (p) => p === '/feed.xml', redirects: (p) => (p === '/old' ? '/a' : p === '/data.md' ? 'https://storage.example.jp/data.md' : null) };

test('行き先・見出し・転送・外部・未判定を分ける', () => {
  const kind = (href) => { const r = judgeLink(href, '/a', site); return `${r.kind}:${r.reason ?? ''}`; };
  for (const href of ['/a', '/a/?q=1', `${SITE_ORIGIN}/`, '#%E7%AF%80', '/a#top', '/feed.xml']) assert.equal(kind(href), 'ok:', href);
  assert.equal(kind('/none'), 'fix:行き先が無い');
  assert.equal(kind('/a#無い'), 'fix:見出しが無い');
  assert.equal(kind('/old'), 'fix:転送を挟む');
  assert.equal(kind('/data.md'), 'excluded:外部の保管先へ転送');
  assert.equal(kind(''), 'fix:空の href');
  assert.equal(kind('https://example.jp/'), 'excluded:外部サイト');
  assert.equal(kind('mailto:a@example.jp'), 'excluded:mailto・tel など');
  assert.equal(kind('/api/x'), 'unjudged:API');
});

test('総数は 4 つの区分の和に一致し、空の書き出しは 0 件になる', () => {
  const dir = mkdtempSync(join(tmpdir(), 'built-links-'));
  try {
    assert.equal(auditBuiltLinks(dir, '').pages, 0);
    mkdirSync(join(dir, 'b'));
    writeFileSync(join(dir, 'index.html'), '<a href="/b">b</a><a href="/x">x</a><a href="https://example.jp">e</a>');
    writeFileSync(join(dir, 'b/index.html'), '<a href="/">top</a>');
    const r = auditBuiltLinks(dir, '');
    assert.deepEqual(r.counts, { total: 4, ok: 2, fix: 1, excluded: 1, unjudged: 0 });
    assert.equal(r.broken[0].target, '/x');
  } finally { rmSync(dir, { recursive: true }); }
});
