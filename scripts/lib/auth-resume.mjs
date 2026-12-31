/** ログイン復旧後、収集専用の作業場所で直近の失敗分だけを取り直す。公開・同期・登録申請は対象外。 */
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { REPO_ROOT } from './repository-paths.mjs';
import { WEEKLY_COLLECT_ENV } from './playwright-auth-profile.mjs';
import { datasetPath } from './datasets.mjs';
import { readJsonIf } from './json-io.mjs';

const STAGES = { a8: ['a8'], moshimo: ['moshimo'], kdp: ['kdp'], note: ['note-traffic', 'note-sales'], coconala: ['coconala'] };

export function interruptedStages(runs, services, now = Date.now()) {
  const wanted = new Set(services.flatMap(s => Object.hasOwn(STAGES, s) ? STAGES[s] : []));
  const found = [];
  for (const run of [...runs].reverse()) {
    for (const stage of run.stages ?? []) {
      if (!wanted.delete(stage.id)) continue;
      const age = now - Date.parse(run.finishedAt);
      if (age >= 0 && age < 7 * 86400000 && !run.afterLogin && !run.commit?.problem &&
        stage.status === 'failed' && stage.causes?.includes('login') && !stage.causes.includes('launch-blocked')) found.push(stage.id);
    }
  }
  return found;
}

export function resumeAfterLogin(services, { root = REPO_ROOT, env = process.env, run = spawnSync } = {}) {
  if (!services.length || env.CI || env.GITHUB_ACTIONS || env[WEEKLY_COLLECT_ENV] === '1') return true;
  const records = readJsonIf(root, datasetPath('state.weekly-collect'));
  if (!interruptedStages(records?.runs ?? [], services).length) return true;
  const result = run('bash', [join(root, 'scripts/scheduled/weekly-review.sh'), '--after-login', services.join(',')], {
    cwd: root, stdio: ['ignore', 'ignore', 'inherit'], env,
  });
  if (result.status !== 0) console.error('ログイン後の収集が未完了です。週次収集の記録を確認してください');
  return result.status === 0;
}
