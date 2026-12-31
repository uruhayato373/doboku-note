// ensureTargetSite（scripts/lib/asp-browser.mjs）: A8 の描画の遅れ・ログイン切れ・失敗時の記録（2026-12-31・DN-1169）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

import { ensureTargetSite, SiteAttributionError } from '../scripts/lib/asp-browser.mjs';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

const ACCOUNT = 'a25050375786';
const ROOT_CFG = { targetSiteName: 'doboku-note', forbiddenSiteText: ['stats47'] };
const LIST = 'https://media-console.a8.net/program/list/partnered';
const LOGIN = 'https://media-console.a8.net/common/re-authentication?messageType=login_required';

/** 開いた直後は空で、待つと late の画面になるページ */
function fakePage(late) {
  let now = { url: LIST, text: '' };
  return {
    url: () => now.url,
    goto: async () => {},
    waitForTimeout: async () => {},
    waitForFunction: async (fn, arg) => {
      now = { ...now, ...late };
      globalThis.location = { href: now.url };
      globalThis.document = { body: { innerText: now.text } };
      try {
        if (!fn(arg)) throw new Error('timeout');
      } finally {
        delete globalThis.location;
        delete globalThis.document;
      }
    },
    locator: () => ({ innerText: async () => now.text }),
    content: async () => `<body>${now.text}</body>`,
    screenshot: async () => {},
  };
}

async function run(late) {
  const dir = mkdtempSync(join(tmpdir(), 'asp-site-'));
  const asp = {
    label: 'A8.net',
    baseUrl: 'https://media-console.a8.net',
    reAuthPattern: 're-authentication|/login',
    siteSeparation: 'none',
    accountId: ACCOUNT,
    accountIdPattern: '(a\\d{11})',
    browser: { timeoutMs: 30000, debugDir: relative(REPO_ROOT, dir) },
  };
  try {
    const result = await ensureTargetSite(fakePage(late), asp, ROOT_CFG, { navigateTo: '/program/list/partnered' }).catch((e) => e);
    const dumps = readdirSync(dir).map((d) => JSON.parse(readFileSync(join(dir, d, 'failure.json'), 'utf8')));
    return { result, dumps };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('口座 ID があとから描画されても待って確認し、記録は残さない', async () => {
  const { result, dumps } = await run({ text: `サイト名 統計で見る都道府県\nメディアID ${ACCOUNT}` });
  assert.equal(result.actualSiteId, ACCOUNT);
  assert.equal(dumps.length, 0);
});

test('遅れてログイン画面へ移されたら、サイトの不一致ではなくログインが必要と伝える', async () => {
  const { result, dumps } = await run({ url: LOGIN, text: 'ログイン' });
  assert.ok(result instanceof Error && !(result instanceof SiteAttributionError));
  assert.match(result.message, /ログインが必要/);
  assert.equal(dumps[0].url, LOGIN);
});

test('待っても口座 ID が出なければ止まり、画面の記録を残す', async () => {
  const { result, dumps } = await run({ text: 'メンテナンス中' });
  assert.ok(result instanceof SiteAttributionError);
  assert.equal(dumps.length, 1);
  assert.equal(dumps[0].step, 'ensure-target-site');
});

test('別の口座の ID が出たら止まる（待つようにしても判定は緩めない）', async () => {
  const { result } = await run({ text: 'メディアID a99999999999' });
  assert.ok(result instanceof SiteAttributionError);
  assert.match(result.message, /不一致/);
});
