// 手元・プレビューの閲覧を GA4 に入れない（DN-1474）。手元の一括検査で 2 日に約 1,200 人ぶんの新規利用者が入っていた。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { isPreviewHost, PREVIEW_HOST } from '../src/lib/preview-host.mjs';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

const PREVIEW = ['localhost', '127.0.0.1', '[::1]', 'app.localhost', 'doboku-note.pages.dev', 'abc123.doboku-note.pages.dev'];
const REAL = ['doboku-note.com', 'www.doboku-note.com', 'localhost.example.com', 'pages.dev.example.com', 'notlocalhost'];

test('手元とプレビューだけを見分ける', () => {
  for (const h of PREVIEW) assert.equal(isPreviewHost(h), true, h);
  for (const h of REAL) assert.equal(isPreviewHost(h), false, h);
});

test('GoogleAnalytics のインラインスクリプトは、手元・プレビューで config を送らない', () => {
  const src = readFileSync(join(REPO_ROOT, 'src/components/GoogleAnalytics.tsx'), 'utf8');
  const script = src.match(/__html: `([\s\S]*?)`/)[1].replace('${PREVIEW_HOST}', String(PREVIEW_HOST)).replace('${gaId}', 'G-TEST');
  assert.doesNotMatch(script, /\$\{/);
  const commands = (hostname) => {
    const window = {};
    const context = { window, location: { hostname }, get dataLayer() { return window.dataLayer; } };
    runInNewContext(script, context);
    return window.dataLayer.map((a) => a[0]);
  };
  for (const h of PREVIEW) assert.deepEqual([...commands(h)], ['js'], h);
  for (const h of REAL) assert.deepEqual([...commands(h)], ['js', 'config'], h);
});

test('イベントの送信も同じ判定を通す', () => {
  const src = readFileSync(join(REPO_ROOT, 'src/lib/gtag.ts'), 'utf8');
  assert.ok(src.indexOf('isPreviewHost(window.location.hostname)') > 0);
  assert.ok(src.indexOf('isPreviewHost(window.location.hostname)') < src.indexOf('window.gtag("event"'));
});
