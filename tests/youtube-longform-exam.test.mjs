import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadRegistry } from '../scripts/lib/qualification-registry.mjs';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';
import { longformExamMeta, longformTitle } from '../scripts/lib/youtube-longform-exam.mjs';

const R = loadRegistry(REPO_ROOT);
const titleOf = (exam, title, extra = '語') => longformTitle(longformExamMeta(R, exam, title, extra).label, title);

test('1級と2級を 1 本で扱う動画は、まとまりの名前を題名の頭に使う', () => {
  assert.equal(titleOf('pipe-work-1', '管工事施工管理技士 試験の全体像｜順番'), '【管工事施工管理技士】試験の全体像｜順番');
  assert.equal(titleOf('building-construction-1', '建築施工管理技士 試験の全体像'), '【建築施工管理技士】試験の全体像');
  assert.equal(titleOf('surveyor', '測量士・測量士補 試験の全体像'), '【測量士・測量士補】試験の全体像');
  const meta = longformExamMeta(R, 'pipe-work-1', '管工事施工管理技士 試験の全体像', '施工管理技士');
  assert.ok(meta.tags.includes('1級管工事施工管理技士') && meta.tags.includes('2級管工事施工管理技士'));
  assert.equal(meta.hashtags, '#管工事 #施工管理技士 #試験対策');
});

test('1 つの資格の動画は、これまでどおり短い名前を使う', () => {
  assert.equal(titleOf('civil-construction-1', '1級土木 第一次検定'), '【1級土木】第一次検定');
  assert.equal(titleOf('assistant-surveyor', '測量士補｜計算問題'), '【測量士補】計算問題');
  assert.deepEqual(longformExamMeta(R, 'civil-construction-1', '水理の基礎', '土木施工管理技士'), {
    label: '1級土木', tags: ['1級土木施工管理技士', '1級土木'], hashtags: '#1級土木 #土木施工管理技士 #試験対策',
  });
});

test('動画パックの資格の一覧（examEnum）は、文面の生成の対象と一致する', () => {
  const src = readFileSync(join(REPO_ROOT, 'scripts/youtube/prepare-youtube-longforms.mts'), 'utf8');
  const target = [...src.match(/const TARGET_EXAMS = \[([\s\S]*?)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]).sort();
  const { examEnum } = JSON.parse(readFileSync(join(REPO_ROOT, 'config/video-content.json'), 'utf8')).manifest;
  assert.ok(target.length > 0);
  assert.deepEqual(target, [...examEnum].sort());
});
