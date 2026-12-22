---
name: reference_shared_worktree_autostash_hazard
description: "git worktree 運用の罠一式。共有.gitのautostash巻き込み・main派生の重複作業・共有フックの入れ直し・Bashの拒否・node_modules/生成物欠落・Turbopack symlink拒否(--webpack)・junction削除・dev server 1dir1プロセス／worktree で git 管理外のデータ（書籍の文字起こし・網羅の判定）を使うときは、リンクでなく中身をコピーし、tracked の未コミットは脇へ置いて rebase する"
metadata:
  type: reference
---

[[feedback_session_start_git_sync]] の具体例。

## stash / checkout は別セッションの autostash を巻き込む
stash は共有 `.git` に保存される。2026-07-15、clean な自分の tree で `git stash` → `pop` したら、他セッションの `--autostash` が残した他人の PNG 群が pop され binary CONFLICT。
- 復旧: `reset --hard` は使わず（ユーザー拒否）、混入ディレクトリだけ `git -c core.quotepath=false checkout HEAD -- "<dir>/"`。**stash は drop せず温存**（所有セッション用）。
- ブランチ横断の確認は `git show <ref>:<path>` / `git diff <ref>` で済ませる。

## main 派生の worktree は重複作業になる
content は develop に蓄積する。main 派生だと develop の新しい note ゲートを丸ごと欠き、旧ゲートしか通らない記事や develop で済んだ作業の重複を作る。着手前に `git rev-list --count HEAD..origin/develop`。遅れていれば `git rebase --onto origin/develop <自分の最初のcommit^>`、develop が既に触ったファイルの競合は `git rebase --skip`（develop 版を採る）。

## 共有 .git/hooks
- `.git/hooks` は全 worktree 共有。「導入済みフックが古い」と出ても、自分のツリーが古いだけのことがある → 案内に従い origin/develop を取り込む（`pre-commit:install` は古い版の上書きを拒否する。`--force` は他セッションのゲートを消す）。
- `node scripts/install-pre-commit.mjs` は `--help` を見ず即上書きする（dry-run が無い・2026-08-26 再発）。試し打ちしない。
- 手で全検査を回すなら `node scripts/pre-commit-dispatch.mjs`。

## EnterWorktree セッションの Bash 拒否（2026-09-08 実測）
heredoc・`for`・`sed -n "${n}p"` のような変数展開・"git" を含む grep パターンが拒否される。`;` `&&` の単純コマンドと `node <file>` は通る → 生成・一括処理は scratchpad の `.mjs` で。作成直後に `git merge --ff-only origin/develop` と `ln -s <本体>/node_modules node_modules`。

**rules の条件付き読み込みを機械で証明する**: rules は起動時に発見されるので同一セッションでは確かめられない。`claude -p "<対象を Read させる指示>" --settings` で `InstructionsLoaded` フックを足し、ログの `file_path` で判定する（自己申告で判定しない）。

## worktree の環境欠落（落ちたらまず「本体では通るか」と CI ログ）
1. node_modules が無い → tsx 経由のテストが数十件だけ赤い。package.json を含む commit は knip-ratchet が「Unused dependencies 増」で偽 FAIL。`ln -s <本体>/node_modules node_modules`（Windows は `cmd /c mklink /J`）。**消す前にリンクだけ外す**（junction は `cmd /c rmdir`。`rm -rf` や `git worktree remove` が辿ると本体の node_modules を消す）。2026-10-08 は Codex の `archive_worktree` 後にも本体が空になった。PowerShell では対象が本体を指す Junction と確かめて `Remove-Item -LiteralPath <link> -Force`（`-Recurse` なし）。
2. 生成物（gitignore）が無い → `src/config/doc-meta-index.json` は本体からコピー（pre-commit・type-check が ENOENT）。`public/quiz/*.json` は `node scripts/build/build-quiz-data.mjs`。
3. Windows の CRLF と `\` 区切りで、`\n` アンカーの regex やパス相対化のテストだけ落ちる → EOL とパス区切りを正規化して書く。

## Turbopack は symlink の node_modules を拒否する
`Symlink [project]/node_modules is invalid` で FATAL（tsc・lint・node test は通るので気づきにくい）。`next dev/build --webpack`（初出 2026-06-27 [[project_svg_figure_governance]]）。
- admin-app を worktree で動かすときも同じ。検証時だけ `tools/admin-app/next.config.mjs` の `repoRoot` を node_modules の実体を含む親へ広げ、commit せず戻す。通常の `npm run admin` は本体で実行すれば問題ない。
- macOS に `timeout` は無いので、background 起動＋`curl --retry-connrefused --retry N`。

## dev server（Next 16 は同一 dir に 1 プロセス）
- 別ポートでも `Another next dev server is already running` で落ちる。並行セッションの admin(:3021) があれば起動せず、`preview_start({url})` でタブを向ける。動かない起動経路を launch.json に残さない。
- **`npm run admin` と `npm run dev` は先頭で 3021/3020 を kill する**。並行時は実行しない（別セッションのサーバーを殺す）。
- `preview_start` は**本体の** `.claude/launch.json` しか読まない。worktree は一時エントリ `bash -c "cd <worktree> && exec npx next dev --webpack -p 3031"` を足し、起動後に消して diff が空に戻るのを確認する。
- E2E を worktree で: `E2E_DEV=1` は 3020 固定で既存サーバーを再利用する。空いていれば worktree の dev を 3020 で起動してから `( cd <worktree> && E2E_DEV=1 node node_modules/@playwright/test/cli.js test <spec> … )`。

## worktree の管理外データ（2026-10-10・DN-0591）
`content/sources/books/<dir>/` の `ocr/*.md`・`coverage/*.json` は worktree に無い。
- `ocr/` は README.md だけ追跡なので空でない: `[ -e ocr ] || ln -s …` はリンクを張らず、`cp -R src/ocr dst/ocr` は `ocr/ocr/` に入れ子になる → `cp -R <src>/ocr/. <dst>/ocr/`
- `audit-reference-book-coverage` は symlink を辿らない → 対象の書籍だけコピーし、終わったら worktree ごと消す。
- tracked の要約（`.claude/state/book-coverage.json`）の未コミットで `rebase` が止まる → stash は使わず、一時置き場へ cp → `git checkout --` → rebase → 戻す。
