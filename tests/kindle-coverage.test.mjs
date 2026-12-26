// 画面が読む収録の一覧が、本の構成と同じであること。古いと「同じ答案が入っている本」を案内し損ねる。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { kindleCoverage } from '../scripts/lib/kindle-coverage.mjs';

test('src/config/kindle-coverage.json は本の構成と一致する（npm run refresh-indexes で更新）', () => {
  const built = kindleCoverage('.');
  assert.ok(Object.keys(built).length > 30, `読んだ本が少なすぎる: ${Object.keys(built).length}`);
  assert.deepEqual(JSON.parse(readFileSync('src/config/kindle-coverage.json', 'utf8')), built);
});
