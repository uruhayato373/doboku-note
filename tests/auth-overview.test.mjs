import test from 'node:test';
import assert from 'node:assert/strict';
import { formatOverview } from '../scripts/lib/auth-overview.mjs';

test('2プロジェクトと部分取得を区別する', () => {
  const out = formatOverview([
    { project: '土木ノート', rows: [{ service: 'example', registered: true, automatic: false, state: '期限内', next: '不要' }] },
    { project: 'Stats47', rows: null },
  ]);
  assert.match(out, /対象 2 プロジェクト \/ 実検査 1 件 \/ 未取得 1/);
  assert.match(out, /example\s+あり\s+不可\s+期限内\s+不要/);
  assert.match(out, /Stats47\s+未取得/);
  assert.match(formatOverview([{ project: 'A', rows: [] }]), /A\s+0件/);
});

test('登録不明・制御文字と非表示の列', () => {
  const out = formatOverview([{ project: 'A', rows: [{ service: 's\u001b', registered: null, automatic: true, secret: 'TOKEN', user: 'HIDDEN' }] }]);
  assert.match(out, /s\s+不明\s+可/);
  assert.ok(!out.includes(String.fromCharCode(27)));
  assert.doesNotMatch(out, /TOKEN|HIDDEN/);
});
