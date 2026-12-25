// メール登録の部品（試作）: URL 未設定で出さない・入力の誤り・同意なし・送信の失敗。外部へは送らない。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { buildSync } from 'esbuild';
import { REPO_ROOT as ROOT } from '../scripts/lib/repository-paths.mjs';

const require = createRequire(join(ROOT, 'package.json'));
function load(rel) {
  const code = buildSync({
    entryPoints: [join(ROOT, rel)], bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic',
    external: ['react', 'react-dom', 'next', 'lucide-react'], tsconfig: join(ROOT, 'tsconfig.json'),
  }).outputFiles[0].text;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', code)(require, module, module.exports);
  return module.exports;
}
const URL_OK = 'https://forms.example.test/serve/abc';
const noSend = async () => { assert.fail('送信してはいけない'); };

test('受け口の URL が空・https でない・送信が未接続なら出さない（本番の設定は今は無効）', async () => {
  const { createElement } = require('react');
  const { renderToStaticMarkup } = require('react-dom/server');
  const Screen = load('src/components/mail/MailSignup.tsx').default;
  assert.equal(renderToStaticMarkup(createElement(Screen)), '', '本番の既定値');
  assert.equal(renderToStaticMarkup(createElement(Screen, { url: URL_OK })), '', '送信が未接続');
  for (const url of [undefined, '', 'http://x.example.test/a', '[URL]', 'https://']) {
    assert.equal(renderToStaticMarkup(createElement(Screen, { url, send: noSend })), '', `screen ${url}`);
  }
  const html = renderToStaticMarkup(createElement(Screen, { url: URL_OK, send: noSend }));
  for (const text of ['type="email"', 'type="checkbox"', '同意します', '停止できます', '/privacy#mail']) assert.ok(html.includes(text), text);
  assert.ok(!/checked=""/.test(html), '同意は初めから入れない');
});

test('入力の誤り・同意なしは送らず、失敗は失敗として返す', async () => {
  const { submitSignup } = load('src/lib/mail/signup.ts');
  const run = (email, consent, send = noSend) => submitSignup({ email, consent }, URL_OK, send);
  assert.ok((await run('', true)).errors.email);
  assert.ok((await run('a@b', true)).errors.email);
  const noConsent = await run('test@example.test', false);
  assert.deepEqual([noConsent.status, Object.keys(noConsent.errors)], ['invalid', ['consent']]);
  assert.equal((await run('test@example.test', true, async () => { throw new Error('offline'); })).status, 'failed');
  const sent = [];
  assert.equal((await run(' test@example.test ', true, async (x) => { sent.push(x); })).status, 'sent');
  assert.deepEqual(sent, [{ email: 'test@example.test', url: URL_OK }]);
});
