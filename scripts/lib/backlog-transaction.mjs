import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, rmdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CLAIMS_PATH, parseClaimsStore } from './todo-lifecycle.mjs';
import { changeTask } from './backlog-work.mjs';
import { datasetPath } from './datasets.mjs';
import { TODO_DIR } from './backlog-lib.mjs';

/** 保存のあとに回す台帳の検査。落ちたら transact が元に戻す。stdio は CLI が inherit、画面が pipe。 */
export function validateLedger(root, stdio = 'inherit') {
  for (const check of ['backlog-schema', 'todo-claims', 'task-plan-links', 'dispatch-log']) {
    execFileSync(process.execPath, ['scripts/checks/check-' + check + '.mjs'], { cwd: root, stdio });
  }
}

/** 状態の変更が読み書きする台帳一式（CLI と管理画面が同じ並びを使う）。 */
export const ledgerPaths = root => ({ text: join(root, TODO_DIR, 'backlog.md'), weekly: join(root, TODO_DIR, 'weekly.md'),
  monthly: join(root, TODO_DIR, 'monthly.md'), claims: join(root, CLAIMS_PATH), dispatch: join(root, datasetPath('state.dispatch-log')) });

const read = path => readFileSync(path, 'utf8');
const encode = data => JSON.stringify(data, null, 2) + '\n';
function replace(path, text) {
  const temp = path + '.tmp-' + process.pid;
  writeFileSync(temp, text);
  renameSync(temp, path);
}

function lineDiff(before, after) {
  const count = text => text.split(/\r?\n/).reduce((m, line) => m.set(line, (m.get(line) ?? 0) + 1), new Map());
  const [a, b] = [count(before), count(after)];
  const only = (x, y) => [...x].flatMap(([line, n]) => Array(Math.max(0, n - (y.get(line) ?? 0))).fill(line)).filter(line => line.trim());
  return { removed: only(a, b), added: only(b, a) };
}

/** 別の worktree で担当中の { root, id, owner, session }。予約の写しでなく、各 worktree の台帳の実体と合うものだけ返す。 */
export function otherOwners(root, common) {
  const registry = join(common, 'dn-backlog-owners.json');
  return (existsSync(registry) ? JSON.parse(read(registry)) : []).filter(r => {
    const path = join(r.root, CLAIMS_PATH);
    return r.root !== root && existsSync(path) && parseClaimsStore(read(path)).claims.some(c =>
      c.id === r.id && c.owner === r.owner && c.session === r.session);
  });
}

// 同じ Git を共有する worktree 間で未コミットの担当も予約する。
// 放棄した worktree の予約は、台帳の実体と突き合わせて次の更新で外す。
export function transact({ root, common, paths, validate }, op, id, args) {
  const lock = join(common, 'dn-backlog-write.lock');
  const registry = join(common, 'dn-backlog-owners.json');
  if (args.commit) mkdirSync(lock);
  try {
    const before = Object.fromEntries(Object.entries(paths).map(([k, path]) => [k, read(path)]));
    const claims = parseClaimsStore(before.claims);
    const dispatch = JSON.parse(before.dispatch);
    const others = otherOwners(root, common);
    if (others.some(r => r.id === id || r.id === args.into)) throw new Error('別の worktree で担当中です');
    const activeCount = new Set([...others, ...claims.claims].map(c => c.id)).size;
    const state = { ...before, claims, dispatch };
    const next = changeTask(state, op, id, { ...args, activeCount });
    const keys = Object.keys(paths).filter(k => JSON.stringify(state[k]) !== JSON.stringify(next[k]));
    const written = new Map();
    if (args.commit) {
      try {
        for (const k of keys) {
          if (read(paths[k]) !== before[k]) throw new Error('同時更新を検出 ' + k);
          const content = typeof next[k] === 'string' ? next[k] : encode(next[k]);
          replace(paths[k], content);
          written.set(k, content);
        }
        validate();
        const owned = next.claims.claims.filter(c => c.id === id).map(({ id, owner, session }) => ({ root, id, owner, session }));
        const local = existsSync(registry) ? JSON.parse(read(registry)).filter(r => r.root === root && r.id !== id) : [];
        replace(registry, encode([...others, ...local, ...owned]));
      } catch (error) {
        for (const [k, content] of written) if (read(paths[k]) === content) replace(paths[k], before[k]);
        throw error;
      }
    }
    const result = { files: keys.map(k => paths[k]), event: next.dispatch.entries[dispatch.entries.length] };
    // 画面の確認用。文章の台帳だけ、消える行と足される行を返す（CLI の出力は変えない）
    if (args.diff) result.changes = keys.filter(k => typeof next[k] === 'string').map(k => ({ file: paths[k], ...lineDiff(before[k], next[k]) }));
    return result;
  } finally {
    if (args.commit) rmdirSync(lock);
  }
}
