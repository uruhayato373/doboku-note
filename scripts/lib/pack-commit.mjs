/**
 * pack-commit.mjs — 動画 1 作品の制作記録だけをコミットする（DN-1571）。
 * 台帳 content/registry は 1 ファイルに資格の全作品の行が入る。ファイルごと commit すると、並べて作っている
 * ほかの作品の途中の行まで入り、その原稿は未コミットなので R12 などで落ちる。HEAD の版に自分の作品の行だけを重ねる。
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { formatJson, parseJson } from './json-io.mjs';

/** HEAD の台帳に、手元の台帳の「自分の行」だけを重ねる。ほかの作品の行は HEAD のまま */
export function mergeOwnRows(head, work, key, mine) {
  const rows = [...(head?.[key] ?? []).filter((r) => !mine(r)), ...(work[key] ?? []).filter(mine)];
  return { ...work, [key]: rows.sort((a, b) => a.id.localeCompare(b.id)) };
}

/**
 * paths は中身ごと、shared（[{ path, key, mine }]）は自分の行だけをコミットする。
 * 一時の index を使うので、ほかの作業が git add 済みの変更を巻き込まない。変更が無ければ false。
 */
export function commitPack(root, { paths, shared = [], message, stdio = 'inherit' }) {
  const git = (args, opts = {}) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, ...opts });
  const dir = mkdtempSync(join(tmpdir(), 'dn-commit-'));
  const env = { ...process.env, GIT_INDEX_FILE: join(dir, 'index') };
  const rows = shared.filter((s) => existsSync(join(root, s.path)));
  const all = [...paths, ...rows.map((s) => s.path)];
  try {
    copyFileSync(resolve(root, git(['rev-parse', '--git-path', 'index']).trim()), env.GIT_INDEX_FILE);
    git(['read-tree', '-m', 'HEAD'], { env });
    git(['add', '--', ...paths], { env });
    for (const { path, key, mine } of rows) {
      const old = spawnSync('git', ['show', `HEAD:${path}`], { cwd: root, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024 });
      if (old.error) throw old.error;
      const head = old.status === 0 ? parseJson(old.stdout, `HEAD:${path}`) : null; // 新しい資格の台帳は HEAD に無い
      const merged = formatJson(mergeOwnRows(head, parseJson(readFileSync(join(root, path), 'utf8'), path), key, mine));
      const sha = git(['hash-object', '-w', '--stdin'], { input: merged }).trim();
      git(['update-index', '--add', '--cacheinfo', `100644,${sha},${path}`], { env });
    }
    if (spawnSync('git', ['diff', '--cached', '--quiet', 'HEAD'], { cwd: root, env }).status === 0) return false;
    git(['commit', '-m', message], { env, stdio });
  } finally { rmSync(dir, { recursive: true, force: true }); }
  git(['reset', '-q', '--', ...all]); // 本来の index の、コミットした分だけを新しい HEAD に合わせる（作業ファイルは変えない）
  return true;
}
