// scripts/lib/session-preflight.mjs（ブラウザを開かない事前確認）と、自動ログインの判定できない失敗の数え上げ。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  chromeTimeToMs, classifySession, cookiesFromChromeRows, cookiesFromState, notificationText, recoveryFor, reloginTargets,
} from '../scripts/lib/session-preflight.mjs';
import { decideFailureMark, UNDETERMINED_LIMIT } from '../scripts/lib/auth-session-refresh.mjs';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

const DAY = 86400000;
const NOW = Date.parse('2026-12-02T00:00:00Z');
const session = { domains: ['note.com'], loginMarkers: ['_note_session_v5'] };

test('Chromium の expires_utc（1601 起点のマイクロ秒）を Unix ミリ秒へ。0 や不正は null', () => {
  assert.equal(chromeTimeToMs((NOW + 11644473600000) * 1000), NOW);
  assert.equal(chromeTimeToMs(0), null);
  assert.equal(chromeTimeToMs('x'), null);
});

test('cookie は対象 domain（サブドメインを含む）の名前と期限だけを写し、値を持ち出さない', () => {
  const rows = [
    { host_key: '.note.com', name: '_note_session_v5', expires_utc: (NOW + 11644473600000) * 1000, has_expires: 1, value: 'SECRET' },
    { host_key: 'evil-note.com', name: '_note_session_v5', expires_utc: 1, has_expires: 1 },
    { host_key: 'www.note.com', name: 'tmp', expires_utc: 0, has_expires: 0 },
  ];
  const got = cookiesFromChromeRows(rows, ['note.com']);
  assert.deepEqual(got.map((c) => c.domain), ['.note.com', 'www.note.com']);
  assert.ok(!JSON.stringify(got).includes('SECRET'));
  assert.equal(got[1].expiresAt, null);
  const fromState = cookiesFromState({ cookies: [{ name: 'a', domain: 'note.com', expires: NOW / 1000, value: 'SECRET' }] }, ['note.com']);
  assert.ok(!JSON.stringify(fromState).includes('SECRET'));
  assert.equal(cookiesFromState({}, ['note.com']), null);
});

test('状態の分類: 失敗印 > 判定不能 > 未ログイン > 期限', () => {
  const c = (days) => [{ name: '_note_session_v5', expiresAt: NOW + days * DAY }];
  assert.equal(classifySession({ session, cookies: c(30), failMark: { at: 'x' }, now: NOW }).state, 'autologin_failed');
  assert.equal(classifySession({ session: { domains: [] }, cookies: c(30), now: NOW }).state, 'unknown');
  assert.equal(classifySession({ session: { ...session, unreadable: '理由' }, cookies: c(30), now: NOW }).state, 'unknown');
  assert.equal(classifySession({ session, cookies: null, now: NOW }).state, 'expired');
  assert.equal(classifySession({ session, cookies: [], now: NOW }).state, 'expired');
  assert.equal(classifySession({ session, cookies: c(-1), now: NOW }).state, 'expired');
  assert.equal(classifySession({ session, cookies: c(2), now: NOW }).state, 'expiring');
  assert.equal(classifySession({ session, cookies: c(30), now: NOW }).state, 'valid');
  assert.equal(classifySession({ session, cookies: [{ name: '_note_session_v5', expiresAt: null }], now: NOW }).state, 'unknown');
});

test('自動で入り直すのは、切れた・切れそうで自動ログインできるものだけ（失敗印・判定不能・手動のサービスは入れない）', () => {
  const services = [
    { service: 'note', autoLogin: true, state: 'expired' },
    { service: 'a8', autoLogin: true, state: 'expiring' },
    { service: 'kdp', autoLogin: true, state: 'autologin_failed' },
    { service: 'coconala', autoLogin: true, state: 'unknown' },
    { service: 'x', autoLogin: false, state: 'expired' },
    { service: 'moshimo', autoLogin: true, state: 'valid' },
  ];
  assert.deepEqual(reloginTargets({ services }).map((s) => s.service), ['note', 'a8']);
  assert.equal(recoveryFor('note', { autoLogin: true, state: 'expired' }), 'npm run auth:refresh -- --service note');
  assert.equal(recoveryFor('kdp', { autoLogin: true, state: 'autologin_failed' }), 'npm run auth:login -- --service kdp');
  assert.equal(recoveryFor('x', { autoLogin: false, state: 'expired' }), 'npm run auth:login -- --service x');
});

test('通知は先頭 1 件と残りの件数。要対応 0 件なら出さない', () => {
  assert.equal(notificationText([]), null);
  const text = notificationText([
    { service: 'note', label: 'note', state: 'expired', recovery: 'npm run auth:refresh -- --service note' },
    { service: 'x', label: 'X', state: 'expired', recovery: 'r' },
  ]);
  assert.match(text, /note: 切れている。復旧: npm run auth:refresh -- --service note ほか 1 件（x）/);
});

test('判定できない失敗は続けて 2 回目で失敗印、2FA と ID/PW 不通は 1 回で印', () => {
  assert.equal(UNDETERMINED_LIMIT, 2);
  assert.deepEqual(decideFailureMark('error', 0), { mark: false, count: 1 });
  assert.deepEqual(decideFailureMark('error', 1), { mark: true, count: 2 });
  assert.deepEqual(decideFailureMark('human_required', 0), { mark: true, count: 0 });
  assert.deepEqual(decideFailureMark('login_failed', 0), { mark: true, count: 0 });
});

test('台帳: 自動ログインするサービスは session を持ち、判定に使う名前か判定できない理由のどちらかがある', () => {
  const registry = JSON.parse(readFileSync(join(REPO_ROOT, '.claude/config/playwright-auth-profiles.json'), 'utf8'));
  for (const [id, entry] of Object.entries(registry.services)) {
    assert.ok(entry.session?.domains?.length, `${id} に session.domains が無い`);
    if (entry.credential.autoLogin && id !== 'coconala') {
      assert.ok(entry.session.loginMarkers?.length || entry.session.unreadable, `${id} は loginMarkers か unreadable が要る`);
    }
  }
});
