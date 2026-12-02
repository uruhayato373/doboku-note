import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moduleStats } from '../scripts/code-audit/design-brief.mjs';
import { moduleOf, DESIGN_AREAS } from '../scripts/lib/architecture-rules.mjs';

test('moduleOf: 2〜3 階層で束ねる', () => {
  assert.equal(moduleOf('src/components/ui/Button/Button.tsx'), 'src/components/ui');
  assert.equal(moduleOf('src/lib/docs.ts'), 'src/lib');
  assert.equal(moduleOf('scripts/lib/x.mjs'), 'scripts/lib');
  assert.equal(moduleOf('tools/admin-app/src/lib/sales.ts'), 'tools/admin-app/src/lib');
});

test('moduleStats: 安定度 I=Ce/(Ca+Ce) と、依存先の方が不安定な辺を候補に出す', () => {
  const e = (from, to) => ({ from, to, typeOnly: false });
  const s = moduleStats([
    e('src/app/a/page.tsx', 'src/lib/x.ts'),
    e('src/components/ui/B/B.tsx', 'src/lib/x.ts'),
    e('src/lib/x.ts', 'src/components/home/H.tsx'), // 安定な lib が不安定な機能の部品に依存
    e('src/components/home/H.tsx', 'src/app/a/page.tsx'),
    e('src/components/home/H.tsx', 'src/components/ui/B/B.tsx'),
  ]);
  const lib = s.modules.find((m) => m.module === 'src/lib');
  assert.deepEqual([lib.ca, lib.ce], [2, 1]);
  assert.ok(s.sdpViolations.some((v) => v.edge === 'src/lib → src/components/home'));
});

test('DESIGN_AREAS: 3 観点に理想形の物差しがある', () => {
  assert.deepEqual(Object.keys(DESIGN_AREAS), ['atomic', 'domain', 'dependency']);
  for (const d of Object.values(DESIGN_AREAS)) assert.ok(d.ideal.length >= 3 && d.dirs.length);
});
