// scripts/lib/stale-browser.mjs のテスト（DN-1316）。実プロセスには触れず、一覧・kill・sleep を注入する。
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { closeOrphans, findStaleBrowsers, heldNotice, parseEtime, parseProcessTree, settleStaleBrowsers } from '../scripts/lib/stale-browser.mjs';
import { failureCauses, labelFailureReason } from '../scripts/lib/weekly-collect-plan.mjs';

const ROOT = '/Users/u/Library/Application Support/doboku-note/playwright-auth/profiles';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const pwChrome = (profile) => `${CHROME} --disable-field-trial-config --user-data-dir=${ROOT}/${profile} --remote-debugging-pipe --no-startup-window`;

const ROWS = [
  { pid: '1', ppid: '0', etimeSec: 9999, command: '/sbin/launchd' },
  // 取り残し: Playwright の印があり、親が居ない
  { pid: '100', ppid: '1', etimeSec: 7200, command: pwChrome('playwright-note-profile') },
  { pid: '101', ppid: '100', etimeSec: 7200, command: `${CHROME} Helper --type=renderer --user-data-dir=${ROOT}/playwright-note-profile` },
  // 持ち主が居る: 人の auth:login
  { pid: '200', ppid: '199', etimeSec: 300, command: pwChrome('playwright-a8-profile') },
  { pid: '199', ppid: '50', etimeSec: 310, command: 'node scripts/ops/playwright-auth.mjs login --service a8' },
  // 親が居ないが Playwright の印が無い（人が手で開いた Chrome）→ 閉じない
  { pid: '300', ppid: '1', etimeSec: 60, command: `${CHROME} --user-data-dir=${ROOT}/playwright-kdp-profile` },
  // ふだんの Chrome（プロファイル置き場の外）→ 対象外
  { pid: '400', ppid: '1', etimeSec: 60, command: `${CHROME} --remote-debugging-pipe` },
];

test('parseEtime: ps の [[DD-]HH:]MM:SS を秒へ・読めなければ null', () => {
  assert.equal(parseEtime('05:03'), 303);
  assert.equal(parseEtime('02:00:01'), 7201);
  assert.equal(parseEtime('1-00:00:00'), 86400);
  assert.equal(parseEtime('abc'), null);
});

test('parseProcessTree: pid・ppid・etime・command（空白を含む）を読む', () => {
  const rows = parseProcessTree(`  100     1    02:00:00 ${pwChrome('playwright-note-profile')}\n garbage\n`);
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].pid, rows[0].ppid, rows[0].etimeSec], ['100', '1', 7200]);
  assert.match(rows[0].command, /Application Support/);
});

test('findStaleBrowsers: 閉じてよいのは Playwright の印があり親の居ない本体だけ・子（--type=）と置き場の外は数えない', () => {
  const r = findStaleBrowsers(ROWS, ROOT, { platform: 'darwin' });
  assert.deepEqual(r.orphans.map((b) => b.pid), ['100']);
  assert.deepEqual(r.held.map((b) => b.pid).sort(), ['200', '300']);
  assert.equal(r.orphans[0].profile, 'playwright-note-profile');
  assert.match(r.held.find((b) => b.pid === '200').parentCommand, /playwright-auth\.mjs login/);
  assert.equal(findStaleBrowsers(null, ROOT), null);
});

test('closeOrphans: 閉じる前に記録を呼び、既に終わっていた（ESRCH）は閉じた扱い・それ以外の失敗は分ける', () => {
  const events = [];
  const kill = (pid) => {
    events.push(`kill ${pid}`);
    if (pid === 2) throw Object.assign(new Error('gone'), { code: 'ESRCH' });
    if (pid === 3) throw Object.assign(new Error('not permitted'), { code: 'EPERM' });
  };
  const r = closeOrphans([{ pid: '1' }, { pid: '2' }, { pid: '3' }], { kill, onBeforeClose: (b) => events.push(`log ${b.pid}`) });
  assert.deepEqual(events, ['log 1', 'kill 1', 'log 2', 'kill 2', 'log 3', 'kill 3']);
  assert.deepEqual(r.closed.map((b) => b.pid), ['1', '2']);
  assert.deepEqual(r.failed.map((b) => b.pid), ['3']);
});

/** 時計と一覧を進める注入 */
function fakeWorld(listSequence) {
  let t = 0;
  let i = 0;
  const killed = [];
  const logs = [];
  return {
    killed,
    logs,
    deps: {
      profilesRoot: ROOT,
      listRows: () => listSequence[Math.min(i++, listSequence.length - 1)],
      kill: (pid) => killed.push(pid),
      sleep: async (ms) => { t += ms; },
      now: () => t,
      log: (m) => logs.push(m),
    },
  };
}

test('settleStaleBrowsers: 取り残しは記録してから閉じ、持ち主の居るものが消えるまで待って clear', async () => {
  const afterClose = ROWS.filter((r) => !['100', '101'].includes(r.pid) && r.pid !== '300');
  const empty = ROWS.filter((r) => ['1', '400'].includes(r.pid));
  const w = fakeWorld([ROWS.filter((r) => r.pid !== '300'), afterClose, empty]);
  const r = await settleStaleBrowsers({ ...w.deps, waitMs: 20 * 60_000, intervalMs: 60_000 });
  assert.equal(r.status, 'clear');
  assert.deepEqual(w.killed, [100]);
  assert.deepEqual(r.closed.map((b) => b.pid), ['100']);
  assert.match(w.logs[0], /持ち主の居ない取り残しを閉じる: pid 100（playwright-note-profile/);
  assert.ok(w.logs.some((m) => /空くのを待つ/.test(m)));
});

test('settleStaleBrowsers: 持ち主の居るものは閉じずに待ち、残れば起動見送りの知らせ（ログイン切れと分かれる）', async () => {
  const w = fakeWorld([ROWS.filter((r) => !['100', '101'].includes(r.pid))]);
  const r = await settleStaleBrowsers({ ...w.deps, waitMs: 3 * 60_000, intervalMs: 60_000 });
  assert.equal(r.status, 'held');
  assert.deepEqual(w.killed, []);
  assert.match(r.notice, /起動を見送り/);
  assert.match(r.notice, /親 pid 199: node scripts\/ops\/playwright-auth\.mjs login/);
  assert.deepEqual(failureCauses(r.notice), ['launch-blocked']);
});

test('settleStaleBrowsers: SIGTERM の後も残る取り残しは 2 度閉じに行かず、待って知らせる（無限ループにしない）', async () => {
  const stuck = ROWS.filter((r) => ['1', '100'].includes(r.pid));
  const w = fakeWorld([stuck]);
  const r = await settleStaleBrowsers({ ...w.deps, waitMs: 2 * 60_000, intervalMs: 60_000 });
  assert.equal(r.status, 'held');
  assert.deepEqual(w.killed, [100]);
  assert.deepEqual(r.held.map((b) => b.pid), ['100']);
});

test('settleStaleBrowsers: 一覧が取れない・置き場が無いときは何も閉じず unknown', async () => {
  const w = fakeWorld([null]);
  assert.equal((await settleStaleBrowsers({ ...w.deps })).status, 'unknown');
  assert.equal((await settleStaleBrowsers({ ...w.deps, profilesRoot: null })).status, 'unknown');
  assert.deepEqual(w.killed, []);
});

test('heldNotice: プロファイル名・起動からの時間・持ち主を並べる', () => {
  const n = heldNotice([{ pid: '200', ppid: '199', profile: 'playwright-a8-profile', etimeSec: 300, parentCommand: 'node x.mjs' }], 20);
  assert.match(n, /20 分待っても残っている — pid 200（playwright-a8-profile・起動から 5 分・親 pid 199: node x\.mjs）/);
});

test('failureCauses: 起動見送りとログイン切れを理由文で切り分け、札を 1 回だけ付ける（DN-1316）', () => {
  const blocked = '[playwright-launch] 起動を見送り: doboku-note のプロファイルを使う Chrome が既に稼働中（pid 13200: /x）';
  assert.deepEqual(failureCauses(blocked), ['launch-blocked']);
  assert.deepEqual(failureCauses('登録リクエスト: Google に未ログイン'), ['login']);
  assert.deepEqual(failureCauses('ABORT: 明細行を 1 件も抽出できなかった'), []);
  const labeled = labelFailureReason(blocked);
  assert.equal(labeled.reason, `【起動見送り（ログイン切れではない）】${blocked}`);
  assert.equal(labelFailureReason(labeled.reason).reason, labeled.reason);
  assert.match(labelFailureReason('Google に未ログイン').reason, /^【ログイン切れ】/);
  assert.equal(labelFailureReason('ABORT: x').reason, 'ABORT: x');
});
