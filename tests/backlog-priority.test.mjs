import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickTasks, parseBacklog } from '../scripts/lib/backlog-lib.mjs';
import { priorityFor, saleEvidence, invalidEstimate } from '../scripts/lib/backlog-priority.mjs';
import { backlogStatus } from '../scripts/lib/backlog-status.mjs';

const today = '2026-12-15';
const opts = { today, month: today.slice(0,7), limit: 100 };
const task = (id, value, effort, rest = {}) => ({
  id, title:'購入案内', tier:'mid', kind:'改善', body:'優先見積: 収益'+value+' 工数'+effort+' テスト', ...rest,
});
const ids = cards => pickTasks(cards, opts).run.map(c=>c.id);

test('同じ収益なら小規模、同じ工数なら大きい寄与、同点は入力順によらない', () => {
  const cards = [task('a',5,4), task('b',4,1), task('d',5,1), task('c',5,1)];
  assert.deepEqual(ids(cards), ['c','d','b','a']);
  assert.deepEqual(ids(cards.reverse()), ['c','d','b','a']);
  assert.ok(!('priority' in cards[0]));
});
test('高優先の不具合と7日以内の期日を保護し、軽微な不具合は負担を考慮する', () => {
  const cards = [task('a',5,1),task('b',1,4,{kind:'不具合'}),task('c',1,4,{tier:'high',kind:'不具合'}),
    task('d',1,4,{due:'2026-12-22'}),task('e',2,2,{due:'2026-12-23'}),task('f',1,4,{due:'2026-12-14'})];
  assert.deepEqual(ids(cards), ['c','f','d','a','e','b']);
  assert.equal(pickTasks(cards, {...opts,today:'2026-12-16'}).run[3].id,'e');
});
test('高得点でも着手条件を迂回せず、同時実行上限も守る', () => {
  const cards = [task('a',1,4), ...[{tier:'hold'},{wait:'承認'},{wip:true},{when:'2027-01'}].map((r,i)=>task('b'+i,5,1,r))];
  assert.deepEqual(ids(cards), ['a']);
  assert.ok(pickTasks(cards,opts).partitionOk);
  assert.deepEqual(ids([...cards, task('c',5,1,{wip:true}), task('d',5,1,{wip:true})]), []);
});
test('販売記録は同じIDでのみ一度加点。欠測・曖昧・部分一致・金額ゼロを除く', () => {
  const row = { productId:'test-product',destination:'note',count:1,amountYen:980,destinationIds:['n123456789abc','dup-123'] };
  const sold = saleEvidence([{coverage:{note:{status:'partial'},amazon:{status:'unmeasured'}},
    rows:[row,row,{...row,productId:'other-product',destinationIds:['dup-123']},
      {...row,productId:'zero-123',amountYen:0},{...row,productId:'missing-123',destination:'amazon'}]}]);
  const score = title => priorityFor(task('a',3,1,{title}),{sold}).score;
  assert.equal(score('test-product n123456789abc'),4);
  assert.equal(priorityFor({ title:'修正', body:'起点: test-product' }, {sold}).evidence,false);
  assert.equal(priorityFor({ title:'修正', body:'対象商品: test-product' }, {sold}).evidence,true);
  assert.equal(priorityFor({ title:'修正', body:'優先見積: 収益3 工数2 既刊\n対象商品: test-product' }, {sold}).score,2);
  assert.equal(score('test-product-v2 dup-123 zero-123 missing-123'),3);
  assert.equal(priorityFor(task('a',3,1,{title:'test-product'})).score,3);
});
test('見積のない新規案件も自動評価し、不正な指定は検査で分かる', () => {
  assert.ok(invalidEstimate('優先見積: 収益3 工数0 根拠'));
  assert.ok(invalidEstimate('優先見積: 収益3 工数1'));
  assert.equal(priorityFor({title:'購入できない',kind:'不具合'}).value,5);
  assert.equal(priorityFor({title:'全件の集計',kind:'制作'}).effort,4);
  assert.equal(priorityFor({title:'販売数を集計する'}).effort,1);
});
test('カード更新でstatusと自動選定の順序がともに切り替わる', () => {
  const md = '## 🟡 中\n'+[1,2].map(i=>'### [DN-000'+i+'] 案内\nタグ: [種類:改善] [起票:2026-12-01]\n\n優先見積: 収益'+i+' 工数1 理由\n').join('');
  for (const [text,first] of [[md,'DN-0002'],[md.replace('収益1','収益5'),'DN-0001']]) {
    assert.equal(backlogStatus(text,[],today).recommendations[0].id,first);
    assert.equal(ids(parseBacklog(text))[0],first);
  }
});
