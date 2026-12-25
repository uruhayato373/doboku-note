/**
 * product-change-history.mjs — note.magazines の過去の版を Git から読み、変更の一覧（product-change-log）にする。
 * Git の履歴は「版を取り出す場所」としてだけ使い、変更日には版の中の取得時刻（fetchedAt）を使う（コミット日は公開日ではない）。
 * 浅い clone（CI）では古い版が無いので、読めた版の範囲が observedDays に出る。読み手は、無い期間を「変更なし」と読まない。
 */
import { execFileSync } from 'node:child_process';
import { datasetPath } from './datasets.mjs';
import { changeLog } from './product-change-log.mjs';

const git = (root, args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });

/** @returns {{ changes: any[], observedDays: string[], versions: number, unreadable: number }} */
export function loadChangeLog(root, { since } = {}) {
  const path = datasetPath('note.magazines');
  const commits = git(root, ['log', '--format=%H', ...(since ? [`--since=${since}`] : []), '--', path]).split('\n').filter(Boolean);
  let unreadable = 0;
  const versions = commits.flatMap((c) => {
    try { return [JSON.parse(git(root, ['show', `${c}:${path}`]))]; } catch { unreadable++; return []; }
  });
  return { ...changeLog(versions), versions: versions.length, unreadable };
}
