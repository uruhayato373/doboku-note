#!/usr/bin/env node
/** Mac上の土木ノートとStats47の保存状態を一覧にする。ブラウザを起動せず、ID・秘密の値を表示しない。 */
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { REPO_ROOT } from '../lib/repository-paths.mjs';
import { hasSecret, loadCredentialRegistry, credentialStoreSupported } from '../lib/credential-store.mjs';
import { runPreflight, STATE_LABELS } from '../lib/session-preflight.mjs';
import { formatOverview } from '../lib/auth-overview.mjs';

const args = parseCliArgs({ 'stats-stdin': { type: 'boolean' } });

function localRows() {
  const services = loadCredentialRegistry();
  return runPreflight({ options: { cwd: REPO_ROOT, repoRoot: REPO_ROOT } }).services.map(row => {
    const { service, autoLogin, state, recovery } = row;
    const entry = services.find(c => c.id === service);
    const registered = credentialStoreSupported() ? [entry.storeItem, entry.sharedStoreItem].filter(Boolean).some(item => hasSecret(item)) : null;
    const next = state === 'valid' ? '不要' : state === 'autologin_failed' || !autoLogin || registered
      ? recovery : 'npm run auth:setup -- --register-login ' + service;
    return { service, registered, automatic: autoLogin, state: STATE_LABELS[state], next };
  });
}

function statsRows() {
  const cwd = join(homedir(), 'stats47');
  const raw = args.statsStdin ? readFileSync(0, 'utf8')
    : execFileSync(process.execPath, ['packages/ops/src/measurement/auth-setup.mjs', '--rows'],
      { cwd, encoding: 'utf8', timeout: 20000, stdio: ['ignore', 'pipe', 'ignore'] });
  const rows = JSON.parse(raw);
  return Array.isArray(rows) && rows.every(row => row && typeof row.service === 'string') ? rows : null;
}

const groups = [['土木ノート', localRows], ['Stats47', statsRows]].map(([project, read]) => {
  try { return { project, rows: read() }; } catch { return { project, rows: null }; }
});
console.log(formatOverview(groups));
if (groups.some(g => !g.rows?.length)) process.exitCode = 2;
