import { existsSync, mkdirSync, readFileSync, renameSync, rmdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CLAIMS_PATH, parseClaimsStore } from './todo-lifecycle.mjs';
import { changeTask } from './backlog-work.mjs';

const read = path => readFileSync(path, 'utf8');
const encode = data => JSON.stringify(data, null, 2) + '\n';
function replace(path, text) {
  const temp = path + '.tmp-' + process.pid;
  writeFileSync(temp, text);
  renameSync(temp, path);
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
    return { files: keys.map(k => paths[k]), event: next.dispatch.entries[dispatch.entries.length] };
  } finally {
    if (args.commit) rmdirSync(lock);
  }
}
