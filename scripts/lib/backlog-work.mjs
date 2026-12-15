import { CLOSED_OUTCOMES, parseWhen, WIP_LIMIT, WAIT_KINDS } from './backlog-lib.mjs';
import { claimTask, releaseTask, ownsClaim, checkCompleteReadiness, parseClaimsStore, removeTaskFromPlanText } from './todo-lifecycle.mjs';
import { deleteCard, detectEol, findCard } from '../ops/backlog-edit.mjs';
import { insertCard, resolveTier, addCard } from '../ops/todo-add.mjs';

function check(ok, message) {
  if (!ok) throw new Error(message);
}
function field(value, label) {
  check(typeof value === 'string' && value.trim() && !/[\r\n\[\]]/.test(value), label + ' は1行で指定してください');
  return value.trim();
}
function date(value) {
  check(/^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) &&
    new Date(value).toJSON()?.startsWith(value), '日付が不正です');
  return value;
}
function editCard(text, card, changes, note = '', tier = null) {
  const eol = detectEol(text);
  const lines = text.split(eol);
  const block = lines.slice(card.startLine - 1, card.endLine);
  const length = block.length;
  const index = block.findIndex(s => /^タグ:/.test(s));
  check(index >= 0, 'タグ行がありません');
  for (const [key, value] of Object.entries(changes)) {
    block[index] = block[index].replace(new RegExp('\\s*\\[' + key + '[:：][^\\]]*\\]', 'g'), '');
    if (value) block[index] += ' [' + key + ':' + field(value, key) + ']';
  }
  if (note) block.push('', note);
  if (tier) {
    const emoji = resolveTier(tier);
    check(emoji, '優先度が不正です');
    return insertCard(deleteCard(text, card.id).text, emoji, block);
  }
  lines.splice(card.startLine - 1, length, ...block);
  return lines.join(eol);
}

/** 一度に全ファイルの更新案を作る。書き込みと事後検査は CLI が行う。 */
export function changeTask(state, op, id, a) {
  const { owner, session, today, reason, verify } = a;
  check(/^DN-\d{4}$/.test(id), 'ID は DN-####');
  field(owner, '--owner');
  if (a.effectDue) check(op === 'done', '効果判定日は done のみ指定できます');
  field(session, '--session');
  const next = structuredClone(state);
  const claims = parseClaimsStore(JSON.stringify(state.claims));
  const history = next.dispatch.entries;
  check(Array.isArray(history), '実行履歴が壊れています');
  const { card, error } = findCard(state.text, id);
  const record = (outcome, extra = {}) => history.push({
    id, at: today, task: card?.title ?? a.title, kind: card?.kind, tier: card?.tier, filed: card?.filed,
    executor: owner, session, outcome, note: reason || a.note || '', verification: verify ?? null,
    commit: a.commitSha ?? null, ...extra,
  });
  const own = ownsClaim(claims, id, a);
  if (a.orphan) {
    check(op === 'release', '孤立解除は release のみ');
    const result = releaseTask(state.text, JSON.stringify(claims), id, a);
    check(result.ok, result.error);
    next.claims = result.claimsStore;
    record('released', { task: card?.title ?? id });
    return next;
  }
  if (op === 'reopen') {
    check(!card && history.some(e => e.id === id && CLOSED_OUTCOMES.has(e.outcome)), '終了履歴がありません');
    field(reason, '--reason');
    field(a.title, '--title');
    check(a.body?.trim() && a.kind !== '定期', '再発の対応内容と完了条件を --body に指定してください');
    const added = addCard(state.text, { ...a, when: a.when ?? (a.due ?? today).slice(0, 7),
      body: '**再発元**　' + id + '　' + reason + '\n\n' + a.body }, { today });
    check(!history.some(e => e.id === added.id), '採番が履歴と衝突しています');
    next.text = added.text;
    record('reopened', { id: added.id, previousId: id, filed: today, kind: a.kind });
    return next;
  }
  if (op === 'review') {
    const closed = history.find(e => e.id === id && e.outcome === 'done' && e.effectDue);
    check(closed && !card && !history.some(e => e.id === id && e.outcome === 'reviewed'), '効果判定待ちの案件がありません');
    check(today >= closed.effectDue && verify?.trim() && reason?.trim(), '判定日以降に --verify と --reason が必要です');
    record('reviewed', { task: closed.task, effectDue: closed.effectDue });
    return next;
  }
  check(card, error);
  if (card.wip || claims.claims.some(c => c.id === id)) check(own && card.wip, '担当・セッションが一致しません');
  if (op === 'claim') {
    check(a.activeCount == null || a.activeCount < WIP_LIMIT, '作業ツリー全体で進行中の上限に達しています');
    const result = claimTask(state.text, JSON.stringify(claims), id, owner, { session, branch: a.branch, month: today.slice(0, 7) });
    check(result.ok, result.error);
    next.claims = result.claimsStore;
    next.text = result.text;
    return next;
  }
  if (op === 'done' || op === 'sweep') {
    check(own && card.wip, '先に claim で担当を登録してください');
    const readiness = checkCompleteReadiness(state.text, JSON.stringify(claims), id, a);
    check(readiness.ok, readiness.checks.filter(c => c.pass === false).map(c => c.detail).join(' / '));
    check(verify?.trim() && a.confirmed, '完了には --verify と --confirm-conditions が必要です');
    if (a.effectDue) check(date(a.effectDue) >= today, '効果判定日は本日以降');
    record(op === 'done' ? 'done' : 'swept', {
      delivery: op === 'done' ? 'implemented' : 'cleanup', effectDue: a.effectDue || undefined,
      prevention: a.prevention ? { type: a.prevention.type, ref: a.prevention.ref } : undefined,
      plan: a.plan ?? null,
    });
  } else if (op === 'merge' || op === 'drop') {
    check(!card.wip && reason?.trim().length >= 10 && a.confirmed, '未着手で理由10字以上と --confirm-conditions が必要です');
    if (op === 'merge') {
      const target = findCard(next.text, a.into).card;
      check(target && target.id !== id && !target.wip, '統合先は別の未着手カードを指定してください');
      const note = '**統合**　' + id + '　' + field(reason, '--reason') + '。' + field(a.note, '--note（引き継ぐ残件）');
      next.text = editCard(next.text, target, {}, note);
      record('merged', { into: a.into, transfer: a.note });
    } else {
      record('dropped', { reopenWhen: field(a.resume, '--resume（再検討条件）') });
    }
  } else {
    field(reason, '--reason');
    if (op === 'observe') {
      record('observed');
      next.text = editCard(state.text, card, {}, '**観測（' + today + '）**　' + reason);
      return next;
    }
    if (op === 'release' || (op === 'wait' && card.wip)) {
      const result = releaseTask(state.text, JSON.stringify(claims), id, a);
      check(result.ok, result.error);
      next.text = result.text;
      next.claims = result.claimsStore;
      if (op === 'release') {
        record('released');
        return next;
      }
    }
    const changes = {};
    if (op === 'wait') {
      check(WAIT_KINDS.includes(a.wait), '待ち理由は ' + WAIT_KINDS.join('・'));
      changes.待ち = a.wait;
      changes.再開 = field(a.resume, '--resume');
    } else if (op === 'resume') {
      check(card.wait, '条件待ちのカードを指定してください');
      changes.待ち = changes.再開 = null;
    } else if (op === 'update') {
      check(!card.wip, '進行中の優先度・日程は解除後に変更してください');
      check(a.tier || a.due || a.when, '--tier / --due / --when を指定してください');
      if (a.due) changes.期日 = a.due === 'none' ? null : date(a.due);
      if (a.when) {
        check(parseWhen(a.when), '--when の書式が不正です');
        changes.時期 = a.when;
      }
    } else throw new Error('未対応の操作 ' + op);
    next.text = editCard(next.text, findCard(next.text, id).card, changes, '', op === 'update' ? a.tier : null);
    record({ wait: 'blocked', resume: 'resumed', update: 'updated' }[op], { changes, newTier: a.tier });
    return next;
  }
  const del = deleteCard(next.text, id);
  check(del.ok, del.error);
  next.text = del.text;
  next.claims.claims = claims.claims.filter(c => c.id !== id);
  for (const key of ['weekly', 'monthly']) {
    if (op === 'merge') {
      next[key] = next[key].split('\n').map(line => line.includes(a.into) ? line :
        line.replaceAll(id, a.into)).join('\n');
    }
    next[key] = removeTaskFromPlanText(next[key], id).text;
  }
  return next;
}
