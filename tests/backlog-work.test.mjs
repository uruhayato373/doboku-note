import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { parseBacklog, pickTasks } from '../scripts/lib/backlog-lib.mjs';
import { changeTask } from '../scripts/lib/backlog-work.mjs';
import { backlogStatus } from '../scripts/lib/backlog-status.mjs';
import { transact } from '../scripts/lib/backlog-transaction.mjs';
import { CLAIMS_PATH } from '../scripts/lib/todo-lifecycle.mjs';
import { validateDispatchLog } from '../scripts/checks/check-dispatch-log.mjs';
import { completedIdsFromDispatchLog } from '../scripts/lib/handoff-extraction.mjs';
import { validateCards } from '../scripts/checks/check-backlog-schema.mjs';

const today = '2026-12-15';
const id = 'DN-0001';
const second = 'DN-0002';
const args = { today, owner:'codex', session:'A', reason:'検証範囲の重複を確認したので整理する' };
const verified = { verify:'npm test 成功', confirmed:true };
function state() {
  const text = '## 🔴 高\n' + [1,2,3,4].map(n => '### [DN-000' + n + '] 作業' + n +
    '\nタグ: [領域:管理] [時期:2026-12] [種類:改善] [起票:2026-12-03]\n\nやること\n').join('\n') + '\n## 🟡 中\n';
  return { text, weekly:id + '・' + second, monthly:id, claims:{claims:[]}, dispatch:{entries:[]} };
}
const act = (s, op, options = {}, target = id) => changeTask(s, op, target, { ...args, ...options });
const status = s => backlogStatus(s.text, s.dispatch.entries, today);

test('担当とセッションの両方を確認し、待ちへ移すと担当を解除する', () => {
  const s = act(state(), 'claim');
  for (const op of ['done','release','observe','wait']) {
    for (const bad of [{owner:'other'}, {session:'other'}]) {
      assert.throws(() => act(s, op, {...verified,...bad}), /一致/);
    }
  }
  const waiting = act(s, 'wait', {wait:'ログイン', resume:'認証後'});
  assert.equal(waiting.claims.claims.length, 0);
  assert.equal(status(waiting).waiting[0].resume, '認証後');
  assert.equal(status(waiting).ready, 3);
  assert.throws(() => act(waiting, 'claim'));
  assert.equal(status(act(waiting, 'resume')).ready, 4);
  assert.equal(status(s).wip.length, 1);
  assert.throws(() => act(s, 'wait', {wait:'観測'}));
  assert.throws(() => act(s, 'wait', {wait:'なし',resume:'不明'}));
});

test('判断日が先の承認待ちは除外し、待ちのタグは対で検査する', () => {
  const s = act(state(), 'wait', {wait:'承認',resume:'確認後'});
  assert.equal(status(s).decisions[0].id, id);
  const future = act(s, 'update', {when:'2027-01', tier:'中'});
  assert.equal(status(future).decisions.length, 0);
  assert.equal(status(future).waiting[0].tier, 'mid');
  const cards = parseBacklog(s.text.replace('[再開:確認後]', ''));
  assert.ok(validateCards(cards, [], {}).some(v => v.rule === 'wait'));
  assert.throws(() => act(s,'update',{due:'2026-02-30'}));
});

test('進行中が3件になると選定と追加のclaimを止める', () => {
  let s = state();
  for (const card of parseBacklog(s.text).slice(0,3)) s = act(s, 'claim', {}, card.id);
  assert.equal(pickTasks(parseBacklog(s.text)).run.length, 0);
  assert.throws(() => act(s, 'claim', {}, 'DN-0004'));
  assert.equal(status(act(s,'release')).wip.length, 2);
});

test('統合では残件と計画の参照を移し、見送りには再検討条件を残す', () => {
  const s = state();
  assert.throws(() => act(s,'merge',{into:second,confirmed:true}));
  assert.throws(() => act(s,'drop',{confirmed:true}));
  const merged = act(s,'merge',{into:second,confirmed:true,note:'公開結果の照合'});
  assert.equal(merged.weekly, second);
  assert.equal(merged.monthly, second);
  assert.match(parseBacklog(merged.text)[0].body,/公開結果の照合/);
  assert.equal(status(merged).flow.merged,1);
  assert.deepEqual([...completedIdsFromDispatchLog(merged.dispatch)], [id]);
  const dropped = act(merged,'drop',{confirmed:true,resume:'要件変更時'}, second);
  assert.equal(dropped.dispatch.entries.at(-1).reopenWhen,'要件変更時');
  assert.equal(status(dropped).flow.dropped,1);
  assert.equal(status(dropped).flow.implemented,0);
  assert.deepEqual(validateDispatchLog(dropped.dispatch).violations,[]);
});

test('観測・整理・実装と効果判定を別に集計し、旧履歴を実装と推定しない', () => {
  const s = act(act(state(),'observe'),'claim');
  assert.equal(completedIdsFromDispatchLog(s.dispatch).size,0);
  assert.match(s.text,/観測（2026-12-15）/);
  assert.throws(() => act(s,'done',{confirmed:true}));
  assert.throws(() => act(s,'done',{verify:'結果のみ'}));
  assert.equal(status(act(s,'sweep',verified)).flow.cleanup,1);
  const done = act(s,'done',{...verified,effectDue:today});
  assert.equal(status(done).effects.pending.length,1);
  assert.equal(status(done).flow.completionRate,25);
  assert.equal(status(done).flow.closed7,1);
  assert.equal(status(done).flow.filed7,0);
  assert.throws(() => act(done,'review',{...verified,today:'2026-12-14'}));
  const reviewed = act(done,'review',verified);
  assert.equal(status(reviewed).effects.reviewed,1);
  assert.throws(() => act(reviewed,'review',verified));
  assert.deepEqual(validateDispatchLog(reviewed.dispatch).violations,[]);
  reviewed.dispatch.entries.push({outcome:'done',at:today});
  assert.equal(status(reviewed).flow.completionRate,null);
  assert.equal(status(reviewed).flow.unclassified,1);
});

test('再発は旧IDを再利用せず、元の完了を残す', () => {
  const done = act(act(state(),'claim'),'done',verified);
  const opts = {title:'再発した事象を調べる', body:'再発の原因を確かめる。',domain:'管理',tier:'中',kind:'不具合'};
  assert.throws(() => act(state(),'reopen',opts));
  const reopened = act(done,'reopen',opts);
  assert.notEqual(reopened.dispatch.entries.at(-1).id,id);
  assert.equal(reopened.dispatch.entries.at(-1).previousId,id);
  assert.equal(status(reopened).flow.reopened,1);
  assert.equal(status(reopened).flow.implemented,1);
});

test('同一Gitの別worktreeと二重着手しない。事後検査失敗時は全ファイルを元に戻す', t => {
  const common = mkdtempSync(join(tmpdir(),'dn-claims-'));
  t.after(() => rmSync(common,{recursive:true,force:true}));
  function env(folder) {
    const root = join(common,folder);
    mkdirSync(join(root,'.claude/state'),{recursive:true});
    const paths = {};
    for (const [k,v] of Object.entries(state())) {
      paths[k] = join(root, k === 'claims' ? CLAIMS_PATH : k);
      writeFileSync(paths[k],typeof v === 'string' ? v : JSON.stringify(v));
    }
    return {root,common,paths,validate:()=>{}};
  }
  const one = env('one'), two = env('two');
  const write = {...args,commit:true};
  transact(one,'claim',id,args);
  transact(one,'claim',id,write);
  assert.throws(() => transact(two,'claim',id,write), /worktree/);
  assert.throws(() => transact(two,'merge',second,{...write,into:id,confirmed:true,note:'移管する'}), /worktree/);
  const snapshot = () => Object.values(one.paths).map(path => readFileSync(path,'utf8'));
  const before = snapshot();
  assert.throws(() => transact({...one,validate:()=>{throw new Error('検査失敗');}},'done',id,{...write,...verified}),/検査失敗/);
  assert.deepEqual(snapshot(),before);
  transact(one,'release',id,write);
  transact(two,'claim',id,write);
  mkdirSync(join(common,'dn-backlog-write.lock'));
  assert.throws(() => transact(one,'claim',second,write),/EEXIST/);
});
