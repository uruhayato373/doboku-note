/** Macの共用口座はStats47のプロファイルと排他制御に集約する。子の出力は状態だけを採用。 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { importSharedState } from './auth-session-refresh.mjs';

const script = 'packages/ops/src/measurement/refresh-session.mjs';
const cwd = join(homedir(), 'stats47');

export function managedByStats(service, { platform = process.platform, installed = () => existsSync(join(cwd, script)) } = {}) {
  return platform === 'darwin' && ['a8', 'moshimo'].includes(service) && installed();
}

export function refreshShared(service, options, { human = false, run = spawnSync, restore = importSharedState } = {}) {
  if (!['a8', 'moshimo'].includes(service)) throw new Error('共用対象外');
  const child = run(process.execPath, [script, service, '--quiet', ...(human ? ['--wait-human'] : [])], {
    cwd, stdio: ['ignore', 'pipe', 'ignore'], timeout: human ? 1600000 : 1100000, encoding: 'utf8',
  });
  let row;
  try { row = JSON.parse(child.stdout.trim().split('\n').at(-1)); } catch { return 'error'; }
  if (row.source !== service) return 'error';
  if (child.status !== 0 || row.status !== 'ok') {
    return ['blocked', 'human_required', 'no_credential', 'login_failed', 'locked'].includes(row.status) ? row.status : 'error';
  }
  const imported = restore(service, options);
  return imported.import || imported.reason === 'local-newer' ? 'ok' : 'error';
}
