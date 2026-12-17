#!/usr/bin/env node
/**
 * backlog — タスクの判断・着手・終了・効果確認を同じ台帳で扱う。
 * npm run backlog -- status [--json] / show DN-#### / search 語句
 * npm run backlog -- daily [--limit 2] [--json]: 今日着手する件を、担当・確認先・次の行動・停止条件つきで出す（読み取りだけ）。
 *   0 = 選定できた（対象なしを含む）/ 2 = 台帳が読めず選定が成り立たない
 * 変更は既定で試行。--commit は file のみ origin/develop に起票し、他は手元の台帳を更新する。
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { readDataset } from '../lib/dataset-io.mjs';
import { datasetPath } from '../lib/datasets.mjs';
import { REPO_ROOT as root, TODO_ROOT } from '../lib/repository-paths.mjs';
import { todayJst } from '../lib/jst-date.mjs';
import { listPlanUnits } from '../lib/plan-units.mjs';
import { liveDocsReferencing, readProjectDocs } from '../checks/check-project-task-refs.mjs';
import { CLAIMS_PATH, parsePrevention } from '../lib/todo-lifecycle.mjs';
import { parseBacklog } from '../lib/backlog-lib.mjs';
import { describePriority } from '../lib/backlog-priority.mjs';
import { backlogStatus } from '../lib/backlog-status.mjs';
import { dailyPlan } from '../lib/backlog-daily.mjs';
import { otherOwners, transact } from '../lib/backlog-transaction.mjs';

const paths = { text: join(TODO_ROOT, 'backlog.md'), weekly: join(TODO_ROOT, 'weekly.md'),
  monthly: join(TODO_ROOT, 'monthly.md'), claims: join(root, CLAIMS_PATH), dispatch: join(root, datasetPath('state.dispatch-log')) };
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const read = path => readFileSync(path, 'utf8');
const print = data => console.log(JSON.stringify(data, null, 2));
const options = Object.fromEntries(['owner','session','reason','note','verify','prevention','effect-due','wait','resume',
  'into','limit','tier','due','when','title','domain','category','kind','body'].map(k => [k, { type: 'string' }]));
for (const key of ['commit','confirm-conditions','orphan','json']) options[key] = { type: 'boolean' };

function status(s) {
  console.log(s.today + '　全' + s.total + '件　着手可 ' + s.ready + '　進行中 ' + s.wip.length + '/' + s.limit +
    '　条件待ち ' + s.waiting.length + '　判断待ち ' + s.hold + '　翌月以降 ' + s.later);
  console.log('■ 着手候補 上位' + s.recommendations.length + '件（再開条件と承認範囲を確認）');
  for (const c of s.recommendations) console.log(c.id, c.title, describePriority(c.priority));
  for (const [label, cards] of Object.entries({ 今日判断すること: s.decisions, 期限超過と今週: s.due,
    進行中: s.wip, 高優先の不具合: s.critical, 条件待ち: s.waiting, 効果判定: s.effects.pending })) {
    console.log('■ ' + label + ' ' + cards.length + '件');
    for (const c of cards) console.log([c.id, c.due, c.title, c.wait, c.resume].filter(Boolean).join('　'));
  }
  const f = s.flow;
  console.log('30日超の着手可 ' + s.aged.length + '　直近28日 実装記録 ' + f.implemented + '　整理 ' + f.cleanup +
    '　統合 ' + f.merged + '　見送り ' + f.dropped + '　再発 ' + f.reopened + '　旧完了（分類なし） ' + f.unclassified +
    '　期間内起票の実装率 ' + (f.completionRate == null ? '集計不可' : f.completionRate + '%'));
}

function daily(p) {
  const line = r => console.log(`${r.id}　[${r.lane}] ${r.title}${r.due ? '　' + r.due : ''}${r.priority ? '　' + describePriority(r.priority) : ''}`);
  console.log(p.today + '　走査 カード' + p.scanned.cards + '・実験' + p.scanned.experiments + '　着手できる残り枠 ' + p.capacity +
    '　対象 ' + Object.entries(p.counts).map(([k, n]) => k + n).join('・'));
  console.log('■ 今日着手する ' + p.run.length + '件');
  for (const r of p.run) {
    line(r);
    console.log('  担当 ' + r.owner + '　確認先 ' + r.where + '\n  次の行動 ' + r.next + '\n  停止条件 ' + r.stop);
  }
  console.log('■ 続けて着手できる ' + p.next.length + '件（先頭5件）');
  p.next.slice(0, 5).forEach(line);
  console.log('■ 運営者の判断・ログイン待ちで確認日が来たもの ' + p.operator.length + '件');
  for (const r of p.operator) { line(r); console.log('  ' + (r.lane === '再開確認' ? r.where : r.next)); }
  for (const [label, rows] of [['直近に確認済みで日付が古いまま', p.stalled], ['確認日のない待ち', p.undated],
    ['別の作業ツリーで担当中', p.claimed], ['次に確認日が来る待ち', p.nextChecks]]) {
    console.log('■ ' + label + ' ' + rows.length + '件');
    for (const r of rows) console.log([r.id, r.check ?? r.due, r.title ?? r.owner + ' ' + r.root].filter(Boolean).join('　'));
  }
  if (p.handled.length) console.log('今日すでに記録したため選ばない ' + p.handled.join(' '));
}

function validate() {
  for (const check of ['backlog-schema','todo-claims','task-plan-links','dispatch-log']) {
    execFileSync(process.execPath, ['scripts/checks/check-' + check + '.mjs'], { cwd: root, stdio: 'inherit' });
  }
}

function main([op = 'status', ...args]) {
  if (op === 'file') {
    execFileSync(process.execPath, [join(root, 'scripts/ops/todo-add.mjs'), ...args], { stdio: 'inherit' });
    return;
  }
  if (op === '--help') {
    console.log('status [--json] | daily [--limit 2] [--json] | show ID | search 語句 | file | claim release wait resume observe update merge drop done sweep reopen review');
    console.log('変更は ID --owner 担当 --session 識別子 を付ける。--commit で手元へ反映。file のみ origin/develop に起票。');
    console.log('詳細は .claude/knowledge/reference/todo-lifecycle.md');
    return;
  }
  const { values: a, positionals } = parseArgs({ args, options, allowPositionals: true });
  const [id] = positionals;
  if (positionals.length !== (['status','daily'].includes(op) ? 0 : 1)) throw new Error('引数を確認してください。backlog --help');
  const today = todayJst();
  const common = git('rev-parse','--path-format=absolute','--git-common-dir');
  if (op === 'daily') {
    const limit = Number(a.limit ?? 2);
    if (!Number.isInteger(limit) || limit < 1) throw new Error('--limit は1以上の整数');
    const { experiments } = readDataset(root, 'business.experiments');
    const plan = dailyPlan({ text: read(paths.text), entries: JSON.parse(read(paths.dispatch)).entries, experiments, today, limit,
      claimed: otherOwners(root, common) });
    return (a.json ? print : daily)(plan);
  }
  if (['show','search','status'].includes(op)) {
    const text = read(paths.text);
    const { entries } = JSON.parse(read(paths.dispatch));
    if (op === 'status') return (a.json ? print : status)(backlogStatus(text, entries, today));
    const cards = parseBacklog(text).filter(c => op === 'show' ? c.id === id : [c.id,c.title,c.body].join(' ').includes(id));
    const history = entries.filter(e => op === 'show' ? [e.id,e.into,e.previousId].includes(id) : [e.id,e.task,e.note].join(' ').includes(id));
    if (op === 'show' && !cards.length && !history.length) throw new Error('該当するカード・履歴がありません');
    return print({ cards, history });
  }

  const closing = ['done','sweep','merge','drop'].includes(op);
  const plan = closing && listPlanUnits(root).find(u => u.taskId === id);
  if (closing) {
    const refs = liveDocsReferencing(readProjectDocs(root), id);
    if (refs.length) throw new Error('参照中の文書を先に更新してください ' + refs.join(', '));
    if (plan) console.warn('計画は自動削除しません。受入条件を確認してください ' + plan.path);
  }
  const prevention = a.prevention && parsePrevention(a.prevention, {
    npmScripts: new Set(Object.keys(JSON.parse(read(join(root, 'package.json'))).scripts)),
    pathExists: p => existsSync(join(root, p)),
  });
  if (prevention && !prevention.ok) throw new Error(prevention.error);
  const result = transact({ root, paths, common, validate }, op, id, {
    ...a, prevention, today, plan: plan?.path, confirmed: a['confirm-conditions'], effectDue: a['effect-due'],
    commitSha: git('rev-parse','--short=12','HEAD'), branch: git('branch','--show-current'),
  });
  print({ applied: !!a.commit, op, id, ...result });
}

try { main(process.argv.slice(2)); }
catch (error) { console.error(error.message); process.exitCode = process.argv[2] === 'daily' ? 2 : 1; }
