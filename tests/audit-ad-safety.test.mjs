/** audit-ad-safety.test.mjs — 全ページの広告の検査: 書き出した HTML から公開 URL を漏れなく作り、画面幅の書き間違いを通さない */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildIdOf, listBuiltRoutes, parseViewports } from '../scripts/checks/audit-ad-safety.mjs';
import { REPRESENTATIVE_ROUTES, resumeMismatch, routesForChanges, summarizeRun } from '../scripts/lib/ad-safety-run.mjs';
import { judgeAdSafety } from '../scripts/lib/ad-safety-inspect.mjs';

test('トップ・下の階層・index を公開 URL に直し、404 と所有権の確認ファイルは数えない', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ad-safety-'));
  try {
    mkdirSync(join(dir, 'exam/a'), { recursive: true });
    for (const f of ['index.html', '404.html', '_not-found.html', 'googleabc123.html', 'exam.html', 'exam/a/index.html', 'exam/a/b.html', 'feed.xml']) writeFileSync(join(dir, f), '');
    assert.deepEqual(listBuiltRoutes(dir), ['/', '/exam', '/exam/a', '/exam/a/b']);
  } finally { rmSync(dir, { recursive: true }); }
});

test('--changed を付けない実行が引数の処理で落ちず、対象 0 件は検査不成立（exit 2）で返す', () => {
  const out = mkdtempSync(join(tmpdir(), 'ad-safety-'));
  try {
    const r = spawnSync(process.execPath, ['scripts/checks/audit-ad-safety.mjs', '--out', out, '--name', 'test-empty'], { encoding: 'utf8' });
    assert.equal(r.status, 2, r.stderr);
    assert.match(r.stderr, /検査不成立: 対象が 0 件/u);
  } finally { rmSync(out, { recursive: true, force: true }); }
});

test('画面幅は「幅x高さ」だけを受け取る', () => {
  assert.deepEqual(parseViewports('390x844,1366x768').map((v) => v.key), ['390x844', '1366x768']);
  assert.throws(() => parseViewports('390'), /書き方が違う/);
});

const ok = (route, viewport = 'm') => ({ route, viewport, issues: [] });

test('0 件・中断（行が足りない）・検査できないページ・一部の不合格は、成功にならない', () => {
  assert.equal(summarizeRun([], [], ['m']).exitCode, 2, '対象 0 件');
  assert.equal(summarizeRun([ok('/a')], ['/a', '/b'], ['m']).exitCode, 2, '途中で止まった');
  assert.equal(summarizeRun([ok('/a')], ['/a'], ['m', 'd']).exitCode, 2, '片方の幅だけ');
  assert.equal(summarizeRun([{ ...ok('/a'), issues: ['検査できない'], incomplete: true }], ['/a'], ['m']).exitCode, 2);
  const failed = summarizeRun([ok('/a'), { ...ok('/b'), issues: ['重なり'] }], ['/a', '/b'], ['m']);
  assert.deepEqual([failed.exitCode, failed.passed, failed.failed.length], [1, 1, 1]);
  assert.equal(summarizeRun([{ ...ok('/a'), issues: ['x'] }, ok('/a')], ['/a'], ['m']).exitCode, 0, '回し直した後の行が正しい');
  assert.equal(summarizeRun([ok('/a'), ok('/old')], ['/a'], ['m']).expected, 1);
});

test('配信が立っていないページは、合格にしない', () => {
  const state = { mains: 1, h1: 'x', textLength: 100, overflowX: 0, slots: [] };
  const base = { status: 200, contentType: 'text/html', state, sweeps: [], failedAssets: [], viewport: { height: 800 } };
  assert.deepEqual(judgeAdSafety(base), []);
  for (const over of [{ status: 500 }, { contentType: 'text/plain' }, { failedAssets: ['a.js'] }, { state: null }]) assert.ok(judgeAdSafety({ ...base, ...over }).length, JSON.stringify(over));
});

test('再開: ビルド・版・幅・設定が同じときだけ引き継ぐ', () => {
  const meta = { build: 'b1', version: 'v1', viewports: ['390x844'], base: 'http://localhost:3025', screens: false };
  assert.deepEqual(resumeMismatch(meta, meta), []);
  for (const [key, value] of [['build', 'b2'], ['version', 'v2'], ['viewports', ['1366x768']], ['base', 'http://localhost:3026'], ['screens', true]]) assert.deepEqual(resumeMismatch(meta, { ...meta, [key]: value }), [key]);
  assert.deepEqual(resumeMismatch({ ...meta, build: null }, { ...meta, build: null }), ['build'], '分からないビルドは一致にしない');
  assert.ok(resumeMismatch(null, meta).length);
});

test('ビルドの識別子は _next/static の下から読み、分からなければ null', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ad-safety-'));
  try {
    assert.equal(buildIdOf(dir), null);
    for (const d of ['chunks', 'media', 'abc123']) mkdirSync(join(dir, '_next/static', d), { recursive: true });
    assert.equal(buildIdOf(dir), 'abc123');
  } finally { rmSync(dir, { recursive: true }); }
});

test('変更ファイル: 記事・ツール・共通部品は代表ページへ絞り、分からないものがあれば全ページ', () => {
  const articles = new Map([['x-guide-a', '/exam/x/guide/a']]);
  assert.deepEqual(routesForChanges(['content/site/x/guide-a/article.mdx', 'src/app/tools/foo/page.tsx', 'tests/a.test.mjs'], articles), { all: false, routes: ['/exam/x/guide/a', '/tools/foo'] });
  assert.equal(routesForChanges(['src/components/ads/AdSlot.tsx'], articles).routes.length, REPRESENTATIVE_ROUTES.length);
  assert.deepEqual(routesForChanges(['docs/a.md'], articles), { all: false, routes: [] }, '対象 0 件は呼び出し側が検査不成立にする');
  for (const file of ['src/styles/globals.css', 'content/site/x/unknown/article.mdx', 'next.config.mjs', 'public/_redirects']) assert.equal(routesForChanges([file], articles).all, true, file);
  assert.equal(routesForChanges([], articles).all, true);
});
