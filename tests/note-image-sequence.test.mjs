import test from 'node:test';
import assert from 'node:assert/strict';
import { waitForImageSequence, deleteTokenParagraph } from '../scripts/lib/note-images.mjs';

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

// DN-1313: キャプションを抜けた直後の Delete が、トークンでなく直前の図を消すことがある。
const fakeEditor = ({ deletes, undoRestores = true }) => {
  const state = { sources: [cdn(1), cdn(2)], token: true, undone: 0, pauses: [] };
  let n = 0;
  return {
    state,
    ops: {
      select: async () => state.token,
      pressDelete: async () => {
        const hit = deletes[Math.min(n++, deletes.length - 1)];
        if (hit === 'image') state.sources = state.sources.slice(0, -1);
        if (hit === 'token') state.token = false;
      },
      tokenPresent: async () => state.token,
      readSources: async () => [...state.sources],
      undo: async () => { state.undone++; if (undoRestores) state.sources = [cdn(1), cdn(2)]; },
      pause: async ms => { state.pauses.push(ms); },
    },
  };
};

test('選択のあと待ってから Delete を押し、トークンだけ消えれば通す', async () => {
  const { state, ops } = fakeEditor({ deletes: ['token'] });
  assert.deepEqual(await deleteTokenParagraph(ops, [cdn(1), cdn(2)]), { ok: true });
  assert.equal(state.pauses[0] > 0, true);
  assert.equal(state.undone, 0);
});

test('Delete で直前の図が消えたら取り消し、選び直してトークンを消す', async () => {
  const { state, ops } = fakeEditor({ deletes: ['image', 'token'] });
  assert.deepEqual(await deleteTokenParagraph(ops, [cdn(1), cdn(2)]), { ok: true });
  assert.equal(state.undone, 1);
  assert.deepEqual(state.sources, [cdn(1), cdn(2)]);
});

test('消えた図を取り消しで戻せなければ img-lost として止める', async () => {
  const { ops } = fakeEditor({ deletes: ['image'], undoRestores: false });
  const result = await deleteTokenParagraph(ops, [cdn(1), cdn(2)]);
  assert.equal(result.ok, false);
  assert.equal(result.lost, true);
});

test('3回とも図を消してしまうなら通さない', async () => {
  const { state, ops } = fakeEditor({ deletes: ['image'] });
  const result = await deleteTokenParagraph(ops, [cdn(1), cdn(2)]);
  assert.equal(result.ok, false);
  assert.equal(result.lost, undefined);
  assert.equal(state.undone, 3);
});
