// 目次の挿入の判定を固定する。
// 経緯（2026-12-22）: 滑らかスクロールの途中で「+」を押してヘッダーに当たり、メニューが開かないまま
// 「検証保留」で通って、有料記事 6 本を目次なしで公開した。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { insertTocBlock, tocVerdict, waitStable } from '../scripts/lib/note-toc.mjs';
import { SAFE_ABORTS } from '../scripts/lib/note-sync-plan.mjs';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

const pause = async () => {};
const reader = (values) => { let i = 0; return async () => values[Math.min(i++, values.length - 1)]; };

test('目次が最初の h2 より前にあるときだけ ok', () => {
  assert.equal(tocVerdict({ tocIdx: 3, h2Idx: 5 }), 'ok');
  assert.equal(tocVerdict({ tocIdx: 7, h2Idx: 5 }), 'misplaced');
  assert.equal(tocVerdict({ tocIdx: -1, h2Idx: 5 }), 'missing');
  assert.equal(tocVerdict({ tocIdx: -1, h2Idx: -1 }), 'no-h2');
});

test('スクロール中の位置では進まず、止まった位置を返す', async () => {
  // 実測: 最初の h2 の位置は -11263 → -5729 → -291 → 88 と動いた
  assert.equal(await waitStable(reader([-11263, -5729, -291, 88, 88, 88]), { pause }), 88);
});

test('止まらない・見つからないときは null（成功にしない）', async () => {
  let n = 0;
  assert.equal(await waitStable(async () => n++, { pause, maxTries: 10 }), null);
  assert.equal(await waitStable(async () => null, { pause, maxTries: 10, times: 1 }), null);
});

test('エディタの操作が全部失敗したら missing を返す（保留にしない）', async () => {
  // 1 回目の evaluate は並びの読み取り、挿入の操作は例外、という最小のページ
  const page = {
    evaluate: async (fn) => { if (String(fn).includes('TABLE-OF-CONTENTS')) return { tocIdx: -1, h2Idx: 4 }; throw new Error('editor hung'); },
    keyboard: { press: pause },
  };
  assert.equal(await insertTocBlock(page, { tag: '[test]' }), 'missing');
});

test('公開と更新は、目次が入らなければ公開・保存の前に止める', () => {
  const src = (name) => readFileSync(join(REPO_ROOT, 'scripts/note', name), 'utf8');
  const publish = src('note-publish.mjs');
  const gate = publish.indexOf("COMMIT && tocStatus !== 'ok'");
  assert.ok(gate > 0 && gate < publish.indexOf('COMMIT && boundaryOk && membershipOk'));
  const update = src('note-update-body.mjs');
  assert.ok(update.indexOf("abortReason = 'toc-failed'") > 0);
  assert.ok(update.indexOf("abortReason = 'toc-failed'") < update.lastIndexOf('await publishLive('));
  assert.ok(SAFE_ABORTS.has('toc-failed'));
});
