import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

const roadmap = JSON.parse(readFileSync(join(REPO_ROOT, 'src/config/pe-construction-roadmap.json'), 'utf8'));
const index = JSON.parse(readFileSync(join(REPO_ROOT, 'src/config/doc-meta-index.json'), 'utf8')).docs;

test('地図の段は 一次 → 必須・選択 → 業務内容の詳細 → 口頭 の順', () => {
  assert.deepEqual(roadmap.steps.map((s) => s.id), ['first-stage', 'written', 'experience', 'oral']);
});

test('地図の記事は全部実在し公開中、links の内部ページも実在する', () => {
  for (const step of roadmap.steps) {
    assert.ok(step.docs.length + (step.links?.length ?? 0) > 0, `${step.id} が空`);
    for (const slug of step.docs) {
      assert.ok(index[slug], `${slug} が索引に無い`);
      assert.notEqual(index[slug].published, false, `${slug} が未公開`);
    }
    for (const link of step.links ?? []) {
      assert.match(link.href, /^\//);
      const path = link.href.split('#')[0];
      if (path.startsWith('/exam/')) {
        const category = path.split('/')[2];
        assert.ok(existsSync(join(REPO_ROOT, 'content/site', category)), `${path} の資格が無い`);
      }
    }
  }
});

test('地図に価格を直書きしない', () => {
  assert.doesNotMatch(JSON.stringify(roadmap), /[¥円]\s*[0-9,]+|[0-9,]+\s*円/);
});
