import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { ADMIN_OWNER, ADMIN_SESSION, WriteRefused, applyChange, authorize, ledgerVersion, parseChange, readLedger, writeAvailable } from '../scripts/lib/backlog-admin-write.mjs';
import { parseBacklog } from '../scripts/lib/backlog-lib.mjs';
import { transact } from '../scripts/lib/backlog-transaction.mjs';
import { CLAIMS_PATH } from '../scripts/lib/todo-lifecycle.mjs';

// 実データは使わない。一時フォルダの架空の台帳だけで確かめる。
const today = '2026-12-18';
const text = '## 🔴 高\n' + [1, 2, 3, 4].map(n => '### [DN-000' + n + '] 作業' + n +
  '\nタグ: [領域:管理] [時期:2026-12] [種類:改善] [起票:2026-12-03]\n\nやること\n').join('\n') + '\n## 🟡 中\n';
function sandbox(t, validate = () => {}) {
  const common = mkdtempSync(join(tmpdir(), 'admin-write-'));
  t.after(() => rmSync(common, { recursive: true, force: true }));
  const root = join(common, 'main');
  mkdirSync(join(root, '.claude/state'), { recursive: true });
  const files = { text, weekly: 'DN-0001', monthly: 'DN-0001', claims: { claims: [] }, dispatch: { entries: [] } };
  const paths = {};
  for (const [k, v] of Object.entries(files)) {
    paths[k] = join(root, k === 'claims' ? CLAIMS_PATH : k);
    writeFileSync(paths[k], typeof v === 'string' ? v : JSON.stringify(v));
  }
  return { root, common, paths, validate, today, branch: 'develop', seen: new Set() };
}
const version = env => ledgerVersion(readLedger(env.paths));
const uuid = n => '00000000-0000-4000-8000-00000000000' + n;
const change = (env, body) => parseChange({ version: version(env), ...body });
const refused = (fn, status, pattern) => assert.throws(fn, e => e instanceof WriteRefused && e.status === status && pattern.test(e.message));
const headers = (extra = {}) => new Headers({ host: '127.0.0.1:3021', origin: 'http://127.0.0.1:3021', 'content-type': 'application/json',
  'x-backlog-token': 'secret-token', 'sec-fetch-site': 'same-origin', ...extra });
const without = name => { const h = headers(); h.delete(name); return h; };

test('既定は閲覧のみ。有効にしても、この Mac から直接開いた画面の要求だけを通す', () => {
  refused(() => authorize({ enabled: false, headers: headers(), token: 'secret-token' }), 403, /閲覧のみ/);
  assert.equal(writeAvailable({ enabled: false, headers: headers() }).ok, false);
  assert.equal(writeAvailable({ enabled: true, headers: headers() }).ok, true);
  authorize({ enabled: true, headers: headers(), token: 'secret-token' });
  authorize({ enabled: true, headers: headers({ 'x-forwarded-for': '::1', 'x-forwarded-host': '127.0.0.1:3021' }), token: 'secret-token' });
  for (const [extra, pattern] of [
    [{ host: 'mac-mini.tailnet.ts.net' }, /127\.0\.0\.1/],
    [{ 'x-forwarded-host': 'mac-mini.tailnet.ts.net' }, /中継/],
    [{ 'x-forwarded-for': '100.64.0.7' }, /別の端末/],
    [{ 'x-forwarded-for': '127.0.0.1, 100.64.0.7' }, /別の端末/],
    [{ 'tailscale-user-login': 'someone@example.com' }, /Tailscale/],
    [{ origin: 'http://evil.example' }, /送信元/],
    [{ origin: 'http://localhost:3021' }, /送信元/],
    [{ 'sec-fetch-site': 'cross-site' }, /別のサイト/],
    [{ 'x-backlog-token': 'wrong-token!' }, /合言葉/],
    [{ 'x-backlog-token': 'short' }, /合言葉/],
  ]) refused(() => authorize({ enabled: true, headers: headers(extra), token: 'secret-token' }), 403, pattern);
  refused(() => authorize({ enabled: true, headers: without('origin'), token: 'secret-token' }), 403, /送信元/);
  refused(() => authorize({ enabled: true, headers: without('x-backlog-token'), token: 'secret-token' }), 403, /合言葉/);
  refused(() => authorize({ enabled: true, headers: headers({ 'content-type': 'text/plain' }), token: 'secret-token' }), 415, /形式/);
  refused(() => authorize({ enabled: true, headers: headers(), token: '' }), 403, /合言葉/);
  assert.equal(writeAvailable({ enabled: true, headers: headers({ 'tailscale-user-login': 'x' }) }).ok, false);
});

test('決めた操作と項目だけを受け取り、コマンド・パス・終了の操作は拒む', () => {
  const v = '0123456789abcdef';
  const bad = body => refused(() => parseChange({ version: v, id: 'DN-0001', ...body }), 400, /./);
  for (const op of ['done', 'sweep', 'merge', 'drop', 'reopen', 'review', 'file', 'rm -rf', '']) bad({ op });
  bad({ op: 'observe', reason: '観測した', path: '/etc/passwd' });
  bad({ op: 'observe', reason: '観測した', commit: true });
  bad({ op: 'observe', reason: '観測した', owner: 'claude' });
  bad({ op: 'observe', id: '../DN-0001', reason: '観測した' });
  bad({ op: 'observe', reason: '改行\nあり' });
  bad({ op: 'observe', reason: '[進行中] を足す' });
  bad({ op: 'observe', reason: 'x'.repeat(301) });
  bad({ op: 'observe' });
  bad({ op: 'observe', reason: '観測した', tier: '高' });
  bad({ op: 'claim', reason: '不要な項目' });
  bad({ op: 'wait', wait: 'なんとなく', resume: '条件（確認 2026-12-30）', reason: '理由' });
  bad({ op: 'wait', wait: '観測', resume: '日付のない条件', reason: '理由' });
  bad({ op: 'update', reason: '理由' });
  bad({ op: 'update', reason: '理由', tier: '最優先' });
  bad({ op: 'update', reason: '理由', due: '12/30' });
  bad({ op: 'update', reason: '理由', when: '2026-13' });
  bad({ op: 'observe', reason: '観測した', confirm: true });
  bad({ op: 'observe', reason: '観測した', confirm: true, requestId: 'not-a-uuid' });
  refused(() => parseChange({ op: 'observe', id: 'DN-0001', reason: '観測した' }), 400, /版/);
  refused(() => parseChange(null), 400, /読めません/);
  refused(() => parseChange([]), 400, /読めません/);
  const ok = parseChange({ version: v, op: 'update', id: 'DN-0001', reason: '期日を決めた', due: '2026-12-30', when: '2026-12..2027-01', tier: '中' });
  assert.deepEqual(ok.args, { reason: '期日を決めた', tier: '中', due: '2026-12-30', when: '2026-12..2027-01' });
  assert.equal(ok.confirm, false);
});

test('確認では何も書かず差分を返し、保存で手元の台帳と履歴に記録する', t => {
  const env = sandbox(t);
  const before = readLedger(env.paths);
  const body = { op: 'wait', id: 'DN-0002', wait: '観測', resume: '集計がそろったとき（確認 2026-12-30）', reason: '計測の途中' };
  const preview = applyChange(env, change(env, body));
  assert.equal(preview.saved, false);
  assert.deepEqual(readLedger(env.paths), before);
  assert.ok(preview.changes[0].added.some(l => l.includes('[待ち:観測]') && l.includes('確認 2026-12-30')));
  assert.ok(preview.changes[0].removed.some(l => l.startsWith('タグ:')));
  assert.equal(preview.version, version(env));

  const saved = applyChange(env, change(env, { ...body, confirm: true, requestId: uuid(1) }));
  assert.equal(saved.saved, true);
  assert.notEqual(saved.version, preview.version);
  assert.equal(saved.version, version(env));
  const card = parseBacklog(readFileSync(env.paths.text, 'utf8')).find(c => c.id === 'DN-0002');
  assert.equal(card.wait, '観測');
  const [event] = JSON.parse(readFileSync(env.paths.dispatch, 'utf8')).entries;
  assert.deepEqual([event.id, event.outcome, event.executor, event.session, event.at], ['DN-0002', 'blocked', ADMIN_OWNER, ADMIN_SESSION, today]);
  assert.equal(readFileSync(env.paths.weekly, 'utf8'), before.weekly);
});

test('画面を開いたあとに台帳が変わっていたら保存を止める。同じ送信は 2 回通さない', t => {
  const env = sandbox(t);
  const stale = change(env, { op: 'observe', id: 'DN-0001', reason: '画面を見て記録', confirm: true, requestId: uuid(1) });
  transact(env, 'observe', 'DN-0003', { owner: 'codex', session: 'A', today, reason: '別の担当の更新', commit: true });
  const mid = readLedger(env.paths);
  refused(() => applyChange(env, stale), 409, /読み込み直して/);
  assert.deepEqual(readLedger(env.paths), mid);
  assert.equal(env.seen.size, 0);

  const first = change(env, { op: 'observe', id: 'DN-0001', reason: '読み直して記録', confirm: true, requestId: uuid(2) });
  applyChange(env, first);
  refused(() => applyChange(env, first), 409, /読み込み直して|処理済み/);
  refused(() => applyChange(env, { ...first, version: version(env) }), 409, /処理済み/);
  assert.equal(JSON.parse(readFileSync(env.paths.dispatch, 'utf8')).entries.filter(e => e.id === 'DN-0001').length, 1);
});

test('別の担当が進めているカードは変えられない。進行中の上限も CLI と同じに効く', t => {
  const env = sandbox(t);
  transact(env, 'claim', 'DN-0001', { owner: 'claude', session: 'A', today, commit: true });
  const before = readLedger(env.paths);
  for (const body of [
    { op: 'release', reason: '運営者が外す' },
    { op: 'observe', reason: '運営者が書く' },
    { op: 'wait', wait: '承認', resume: '了承後（確認 2026-12-30）', reason: '止める' },
    { op: 'claim' },
  ]) refused(() => applyChange(env, change(env, { id: 'DN-0001', confirm: true, requestId: uuid(3), ...body })), 422, /一致しません/);
  assert.deepEqual(readLedger(env.paths), before);

  applyChange(env, change(env, { op: 'claim', id: 'DN-0002', confirm: true, requestId: uuid(4) }));
  applyChange(env, change(env, { op: 'claim', id: 'DN-0003', confirm: true, requestId: uuid(5) }));
  refused(() => applyChange(env, change(env, { op: 'claim', id: 'DN-0004', confirm: true, requestId: uuid(6) })), 422, /上限/);
  const claims = JSON.parse(readFileSync(env.paths.claims, 'utf8')).claims;
  assert.deepEqual(claims.filter(c => c.owner === ADMIN_OWNER).map(c => [c.id, c.session, c.branch]), [['DN-0002', ADMIN_SESSION, 'develop'], ['DN-0003', ADMIN_SESSION, 'develop']]);
  applyChange(env, change(env, { op: 'release', id: 'DN-0002', reason: '今日は進めない', confirm: true, requestId: uuid(7) }));
  refused(() => applyChange(env, change(env, { op: 'update', id: 'DN-0003', reason: '進行中の変更', tier: '中', confirm: true, requestId: uuid(8) })), 422, /解除後/);
  refused(() => applyChange(env, change(env, { op: 'resume', id: 'DN-0004', reason: '待ちでない', confirm: true, requestId: uuid(9) })), 422, /条件待ち/);
  refused(() => applyChange(env, change(env, { op: 'observe', id: 'DN-0999', reason: '無いカード', confirm: true, requestId: uuid(9) })), 422, /./);
});

test('途中で失敗したら台帳を元に戻し、送信の番号も使えるままにする。ほかの更新中は待たせる', t => {
  let fail = true;
  const env = sandbox(t, () => { if (fail) throw new Error('事後の検査で不整合'); });
  const before = readLedger(env.paths);
  const body = { op: 'update', id: 'DN-0001', reason: '期日を決めた', due: '2026-12-30', confirm: true, requestId: uuid(1) };
  refused(() => applyChange(env, change(env, body)), 422, /事後の検査/);
  assert.deepEqual(readLedger(env.paths), before);
  assert.equal(env.seen.size, 0);

  mkdirSync(join(env.common, 'dn-backlog-write.lock'));
  refused(() => applyChange(env, change(env, body)), 409, /進行中/);
  rmSync(join(env.common, 'dn-backlog-write.lock'), { recursive: true });
  assert.deepEqual(readLedger(env.paths), before);

  fail = false;
  assert.equal(applyChange(env, change(env, body)).saved, true);
  assert.equal(parseBacklog(readFileSync(env.paths.text, 'utf8')).find(c => c.id === 'DN-0001').due, '2026-12-30');
});
