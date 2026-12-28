/**
 * dir-lock.mjs — ファイル 1 本の「読み直して書く」を排他する（mkdir は原子的）。
 * 長く動く処理が、読んだ時点の中身を丸ごと書き戻して、ほかの書き手の変更を消すのを防ぐ
 * （drive-manifest は DN-0656、動画の plan.json は DN-1571）。依存ゼロ。
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

/** path の排他を取って fn を実行する。取れなければ待ち、10 分より古い lock は落ちた書き手の残骸として外す */
export function withDirLock(path, fn, { waitMs = 120_000 } = {}) {
  const lock = path + '.lock';
  const deadline = Date.now() + waitMs;
  mkdirSync(dirname(path), { recursive: true });
  for (;;) {
    try { mkdirSync(lock); break; } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      try {
        const age = Date.now() - Number(readFileSync(join(lock, 'at'), 'utf-8'));
        if (age > 600_000) { rmSync(lock, { recursive: true, force: true }); continue; }
      } catch { /* at を書く前の一瞬。待つ */ }
      if (Date.now() > deadline) throw new Error(`lock が ${Math.round(waitMs / 1000)} 秒取れない（${lock}）。同じファイルを書く別の処理が動いていないか確かめる`);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200);
    }
  }
  try { writeFileSync(join(lock, 'at'), String(Date.now())); return fn(); }
  finally { rmSync(lock, { recursive: true, force: true }); }
}
