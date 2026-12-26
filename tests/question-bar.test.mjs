import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AD_GUARD, BAR_MIN_HEIGHT, BAR_TOP, questionBarState } from '../src/lib/question-bar.mjs';

const base = { anchorBottom: -10, endTop: 5000, viewportHeight: 844, ads: [] };
const barBottom = BAR_TOP + BAR_MIN_HEIGHT;

test('冒頭の一覧が上へ外れてから、最後の解説が終わるまで出す', () => {
  assert.equal(questionBarState(base).visible, true);
  assert.equal(questionBarState({ ...base, anchorBottom: 1 }).visible, false);
  assert.equal(questionBarState({ ...base, endTop: barBottom }).visible, false);
  assert.equal(questionBarState({ ...base, endTop: barBottom + 1 }).visible, true);
});

test('広告がどの位置にあっても、出ているバーと開いた一覧は重ならない', () => {
  let shown = 0;
  for (const viewportHeight of [360, 640, 844, 1080]) for (const adHeight of [90, 250, 600, 1600]) {
    for (let top = -adHeight - 5; top < viewportHeight + 5; top += 3) {
      const ad = { top, bottom: top + adHeight };
      const { visible, panelMax } = questionBarState({ ...base, viewportHeight, ads: [ad] });
      if (!visible) continue;
      shown += 1;
      assert.ok(ad.bottom <= 0 || ad.top >= barBottom + panelMax, `top=${top} height=${adHeight}`);
      assert.ok(panelMax >= 120, `一覧が低すぎる ${panelMax}`);
    }
  }
  assert.ok(shown > 100, '出ている位置を検査していない');
});

test('広告が過ぎたら戻す', () => {
  const at = (top) => questionBarState({ ...base, ads: [{ top, bottom: top + 280 }] }).visible;
  assert.equal(at(barBottom + AD_GUARD), true);
  assert.equal(at(barBottom + AD_GUARD - 1), false);
  assert.equal(at(-279), false);
  assert.equal(at(-280), true);
});
