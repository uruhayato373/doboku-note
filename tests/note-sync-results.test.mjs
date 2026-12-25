import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyNoteSyncRun, reconcileNoteSync } from '../scripts/lib/note-sync-results.mjs';

const items = ['na1', 'nb2', 'nc3', 'nd4'].map((noteId) => ({ noteId, path: `article/${noteId}`, parts: ['body'] }));

test('quota stop retains actual failure and success while deferring the current and subsequent articles', () => {
  const result = classifyNoteSyncRun(items, '[article] na1\n[OK] saved\n[article] nb2\n[FAIL] UI mismatch\n[article] nc3\n[5] ABORT: quota\n[DEFER] nc3 attachment-daily-limit: retry tomorrow\n');
  assert.equal(result.attempted, 3);
  assert.equal(result.updated.length, 1);
  assert.equal(result.failed.length, 1);
  assert.deepEqual(result.deferred.map((x) => x.path), ['article/nc3', 'article/nd4']);
  assert.equal(result.dailyLimit, true);
});

test('missing output and ordinary failure are never turned into quota deferral or success', () => {
  const result = classifyNoteSyncRun(items, '[article] na1\n[OK] saved\n[article] nb2\n[FAIL] failed\n');
  assert.equal(result.attempted, 2);
  assert.equal(result.updated.length, 1);
  assert.equal(result.failed.length, 3);
  assert.equal(result.deferred.length, 0);
  assert.equal(result.dailyLimit, false);
});

test('空きメモリの関所で起動しなかった回は、全記事を失敗でなく low-memory の延期にする（DN-0954）', () => {
  const out = 'LaunchGuardError: 空きメモリ 1055MB < 閾値 1200MB。Claude Desktop / ChatGPT / Chrome のタブを閉じてから再実行\n    at guardBrowserLaunch\n';
  const result = classifyNoteSyncRun(items, out);
  assert.match(result.launchBlocked, /^low-memory/);
  assert.equal(result.failed.length, 0);
  assert.equal(result.deferred.length, 4);
  assert.match(result.deferred[0].reason, /^low-memory: 空きメモリ不足でブラウザを起動しなかった（1055MB < 閾値 1200MB）$/);
});

test('空きメモリの印が無ければ、記事の行の無い記事は従来どおり「結果なし」の失敗', () => {
  const result = classifyNoteSyncRun(items, '');
  assert.equal(result.launchBlocked, null);
  assert.equal(result.failed.length, 4);
  assert.match(result.failed[0].reason, /^結果なし/);
});

test('別の Chrome が稼働中で起動を見送った回も、全記事を失敗でなく browser-busy の延期にする（DN-1316）', () => {
  const out = 'LaunchGuardError: [playwright-launch] 起動を見送り: doboku-note のプロファイルを使う Chrome が既に稼働中（pid 13200: /x/profiles/playwright-note-profile）\n';
  const result = classifyNoteSyncRun(items, out);
  assert.equal(result.failed.length, 0);
  assert.equal(result.deferred.length, 4);
  assert.match(result.deferred[0].reason, /^browser-busy: .*ログイン切れではない/);
});

test('時間切れの当人は再試行せず、後続の未着手だけを次のプロセスへ戻す', () => {
  const log = '[article] na1\n[OK] saved\n[article] nb2\n[TIMEOUT] nb2 が 12 分で終わらない\n[done] ok=1 fail=1 skip=0 deferred=0 / 4';
  const result = classifyNoteSyncRun(items, log);
  assert.equal(result.attempted, 2);
  assert.equal(result.updated.length, 1);
  assert.deepEqual(result.failed.map(x => x.path), ['article/nb2']);
  assert.match(result.failed[0].reason, /TIMEOUT/);
  assert.deepEqual(result.remaining, items.slice(2));
  // 出力の末尾が欠けたり、その後にも別の記事が始まっていたりする場合は自動で再開しない。
  assert.deepEqual(classifyNoteSyncRun(items, log.split('[done]')[0]).remaining, []);
  assert.deepEqual(classifyNoteSyncRun(items, log + '\n[article] nc3').remaining, []);
  assert.deepEqual(classifyNoteSyncRun(items, log.replace('TIMEOUT] nb2', 'TIMEOUT] na1')).remaining, []);
});

test('選んだ記事が更新・失敗・次回へのどれか 1 つに入っているときだけ、件数が合ったと判定する（DN-1357）', () => {
  const [a, b, c, d] = items;
  assert.equal(reconcileNoteSync(items, { updated: [a], failed: [b], deferred: [c, d] }).ok, true);
  const lost = reconcileNoteSync(items, { updated: [a], failed: [b], deferred: [c] });
  assert.equal(lost.ok, false);
  assert.deepEqual(lost.missing, [d]);
  const twice = reconcileNoteSync(items, { updated: [a], failed: [a, b], deferred: [c, d] });
  assert.deepEqual(twice.duplicated, [a.path]);
  assert.deepEqual(reconcileNoteSync([a], { updated: [a, b] }).unexpected, [b.path]);
});
