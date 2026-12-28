/**
 * index-snapshot.mjs — コミットされる中身（git の index）で検査するための、読み取り専用の写しを作る（DN-1571）。
 * 動画の台帳は 1 ファイルに資格の全作品の行が入り、検査も全作品を見る。作業コピーを読むと、並べて作っている
 * ほかの作品の途中経過で合格した作品のコミットが止まり、逆にコミットされる中身の壊れは見落とす。
 * content/sns と content/registry だけを index から書き出し、残りは作業コピーへのリンクにする。
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const FROM_INDEX = ['sns', 'registry'];

function link(from, to) {
  if (statSync(from, { throwIfNoEntry: false })?.isDirectory()) symlinkSync(resolve(from), to, 'junction'); // Windows はフォルダの junction なら権限が要らない
  else if (statSync(from, { throwIfNoEntry: false })) copyFileSync(from, to);
}

/** 写しを作り { root, done } を返す。done() で消す（リンクの先には触れない） */
export function indexSnapshot(repo, { env = process.env } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'dn-index-'));
  try {
    for (const name of readdirSync(repo)) if (name !== 'content' && name !== '.git') link(join(repo, name), join(root, name));
    mkdirSync(join(root, 'content'));
    for (const name of readdirSync(join(repo, 'content'))) if (!FROM_INDEX.includes(name)) link(join(repo, 'content', name), join(root, 'content', name));
    const git = (args, opts = {}) => execFileSync('git', args, { cwd: repo, env, maxBuffer: 64 * 1024 * 1024, ...opts });
    const files = git(['ls-files', '-z', '--', ...FROM_INDEX.map((d) => `content/${d}`)]);
    git(['checkout-index', '-z', '--stdin', '-q', `--prefix=${root.replaceAll('\\', '/')}/`], { input: files });
  } catch (error) { rmSync(root, { recursive: true, force: true }); throw error; }
  return { root, done: () => rmSync(root, { recursive: true, force: true }) };
}
