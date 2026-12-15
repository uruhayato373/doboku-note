import test from 'node:test';
import assert from 'node:assert/strict';
import { waitForImageSequence } from '../scripts/lib/note-images.mjs';

const cdn = n => 'https://example.org/' + n + '.png';
const track = (frames, previous = []) => {
  let i = 0, ms = 0;
  return waitForImageSequence(async () => frames[Math.min(i++, frames.length - 1)], previous, {
    now: () => ms, pause: async dt => { ms += dt; }, timeoutMs: 12000,
  });
};

test('9枚の図を順に確認し、各blobの確定を待つ。短い再描画や同じ画像の再利用にも対応', async () => {
  let previous = [];
  for (let n = 1; n <= 9; n++) {
    const src = cdn(n % 3);
    const result = await track([[...previous, 'blob:pending'], [], [...previous, src]], previous);
    assert.equal(result.ok, true);
    assert.deepEqual(result.sources, [...previous, src]);
    previous = result.sources;
  }
});

test('確定済みの図が1枚消えた場合、合計数だけで通さず位置を報告する', async () => {
  const result = await track([[cdn(1), cdn(3)]], [cdn(1), cdn(2)]);
  assert.equal(result.ok, false);
  assert.equal(result.lostIndex, 1);
  assert.equal(result.missing, 1);
  assert.equal((await track([[cdn(1)], [cdn(1), cdn(2)], [cdn(1)]], [cdn(1)])).lostIndex, 1);
});

test('blobのまま・空のsrc・過剰な画像を確定済みとしない', async () => {
  for (const frame of [['blob:pending'], [null], [''], [cdn(1), cdn(2)]]) {
    const result = await track([frame]);
    assert.equal(result.ok, false);
    assert.equal(result.missing, 0);
  }
});
