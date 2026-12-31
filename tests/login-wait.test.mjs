// ログイン中に画面を動かさない判定（scripts/lib/login-wait.mjs）と、各サービスの着くホスト（2026-12-31・DN-1169）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canLeaveLoginPage, hostsOf } from '../scripts/lib/login-wait.mjs';
import { loadAuthAdapter } from '../scripts/lib/playwright-auth-adapters.mjs';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

const can = (service, url, extra = {}) => {
  const a = loadAuthAdapter(service, { repoRoot: REPO_ROOT });
  return canLeaveLoginPage({ url, previousUrl: url, settledHosts: [...a.settledHosts, ...hostsOf(a.checkUrl)], loginPattern: a.expiredPattern, ...extra });
};

test('A8: 外部のログインページと /sso/login では動かさず、管理画面に着いたら動かす', () => {
  assert.equal(can('a8', 'https://auth.a8.net/realms/a8/protocol/openid-connect/auth'), false);
  assert.equal(can('a8', 'https://media-console.a8.net/sso-migration'), false);
  assert.equal(can('a8', 'https://media-console.a8.net/sso/login'), false);
  assert.equal(can('a8', 'https://media-console.a8.net/top'), true);
});

test('転送の途中（URL が変わった直後）とパスワード欄が出ている画面では動かさない', () => {
  const url = 'https://media-console.a8.net/top';
  assert.equal(can('a8', url, { previousUrl: 'https://media-console.a8.net/sso/callback' }), false);
  assert.equal(can('a8', url, { hasPasswordField: true }), false);
});

test('確認ページとログイン後のホストが違う Google・KDP も、ログイン後は動かし、途中は動かさない', () => {
  assert.equal(can('google', 'https://myaccount.google.com/'), true);
  assert.equal(can('google', 'https://accounts.google.com/v3/challenge'), false);
  assert.equal(can('kdp', 'https://kdp.amazon.co.jp/ja_JP/bookshelf'), true);
  assert.equal(can('kdp', 'https://www.amazon.co.jp/ap/mfa'), false);
});

test('affiliate:status の待ち: 外部のログイン中は動かさず未ログイン扱い、管理画面に着いてから判定ページへ移す', async () => {
  const { isAspLoggedIn, waitForAspLogin } = await import('../scripts/lib/asp-browser.mjs');
  const asp = {
    siteSeparation: 'none',
    reAuthPattern: 're-authentication|/login',
    accountIdPattern: '(a\\d{11})',
    browser: { timeoutMs: 1000, loginMaxWaitMs: 5000 },
  };
  const readyUrl = 'https://media-console.a8.net/home';
  const external = 'https://sso.example.com/authorize';
  let now = { url: external, text: 'メールアドレス' };
  let waits = 0;
  const moves = [];
  const page = {
    url: () => now.url,
    goto: async (url) => {
      moves.push({ from: now.url, to: url });
      now = { url, text: 'メディアID a25050375786' };
    },
    waitForTimeout: async () => {
      waits += 1;
      if (waits === 30) now = { url: 'https://media-console.a8.net/top', text: '' };
    },
    waitForFunction: async () => {},
    locator: () => ({ innerText: async () => now.text, count: async () => 0 }),
  };
  assert.equal(await isAspLoggedIn(page, asp), false);
  await waitForAspLogin(page, asp, { ready: (p) => isAspLoggedIn(p, asp), readyUrl, label: 'test' });
  assert.deepEqual(moves, [{ from: 'https://media-console.a8.net/top', to: readyUrl }]);
  assert.equal(await isAspLoggedIn(page, asp), true);
});
