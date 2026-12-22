---
name: feedback_session_start_git_sync
description: "着手前に git fetch で origin との遅れ確認。未 push 先行の develop から PR を切らない・worktree 削除は push 確認後。並行セッションは常態で、pathspec commit・staged 確認・他人の変更は戻さない/stash しない・feature は worktree・push 前の巻き込み確認"
metadata:
  type: feedback
---

着手前に `git fetch -q origin && git log --oneline main..origin/main | head` で **origin との遅れ**を必ず確認する（CLAUDE.md §1）。
**Why:** 2026-06-11、43 commit 遅れのまま作業し、origin で完了済みの公開配線を劣化版で重複させた。
- 遅れていれば追従してから着手（**勝手な reset はユーザー確認後**）。古いベース上の commit を push しない。note の公開状態は origin の `note-magazines.ts` が真実源。

## 未 push 先行の develop から feature を切らない
PR の squash が未 push の全 commit を巻き込む（2026-06-03、他セッションの69ファイルが「カード幅修正」名で載った）。
- 切る前に `git rev-list --count origin/develop..develop` が0か確認。
- 分岐した develop の整合に **`git reset --hard` 禁止**。`git merge origin/develop`。
- `gh pr merge` の「Not possible to fast-forward」は GitHub 側成功・手元更新だけ失敗のことがある。origin を実査する。

## commit を grep に通さない・worktree 削除は push 確認後
`git commit … | grep` は失敗が見えず先へ進む。pre-commit が止めたまま `worktree remove --force` して消した（`git fsck --unreachable` の dangling blob から回復）。commit は `git log --oneline -1` で自分の件名を確認。worktree 削除は push 成功を確認した別コマンドで `&&`。

## 並行セッションは常態（ユーザー確認済み 2026-06-11）
複数セッションが同じ作業ツリー・`.git` で commit する。reflog・develop 先端・未コミットが勝手に動くのは正常。`.git/logs/HEAD` は全プロセスの移動が混ざる。自分のツール呼び出し履歴と committer 時刻で切り分ける。
- **他セッションの変更は触らない**。想定外の diff を `checkout --`/`restore` で戻さない（他人の成果を消した実例あり）。
- **pathspec commit**: `git commit -m "…" -- <pathspec>`。bare commit・`git add -A`・`git add .` 禁止。`[...slug]` を含むパスは `--literal-pathspecs`。pre-commit が書き換えた内容は post-commit が index を揃えるが、`MM` が残ったら `git reset -q -- <path>`。
- `git add` を明示しても、確認と commit の間に他セッションが stage して混入する。commit 前に `git diff --cached --name-only`（複数ファイル・並行中は必須）、想定外は `git restore --staged`。
- 片付けの restore は自分のファイルを名指し（worktree へ移した patch の対象だけ）。`git diff --name-only | xargs git restore` を使わない。先に `git branch --show-current` と `git status` が開始時と同じか見る。
- 重要ファイルは編集即 commit。push 前に `git log origin/develop..HEAD` で他人の commit を確認・報告。
- **手元の develop を進める**: `git branch --show-current` は表示だけでは止まらない（別セッションが feature へ切り替えていて相手の枝を進めた）。checkout していなければ `git fetch origin develop:develop`、checkout 中は `[ "$(git branch --show-current)" = develop ] && git merge --ff-only origin/develop`。
- **feature ブランチは共有ツリーで `checkout -b` しない**。`ListAgents` で確認し、いれば `git worktree add .claude/worktrees/<name> -b <branch> origin/develop`（切替中に他セッションが自分の枝へ commit した）。
- **worktree へ `cd` で入らない**（作業ディレクトリが移り、自分とサブエージェントの書き込み先がずれる）。`git -C <絶対パス>` か `( cd <dir> && … )`。
- worktree は node_modules が無いと pre-commit が落ちる。node_modules/.local を symlink すれば動く。
- 作業ツリー・共有 index に触れず特定ブランチへ載せるには、一時 `GIT_INDEX_FILE` + `read-tree`→`update-index --cacheinfo`→`write-tree`→`commit-tree`→`update-ref <ref> <new> <old>`。
- develop は秒単位で動く。並行中の履歴整形（reset/rebase）はしない。コード変更は並行バッチが落ち着いてから単独で。

## カードの着手記録は PR に入れず develop へ直接 commit
PR に `todo:claim` の変更を入れると todo-claims.json が衝突する。着手記録は develop で claim→pathspec commit→push、完了（`todo:complete`）も PR マージ後に develop で行う。

## 他セッションの未コミットで取り込めないときの push（2026-11-28）
**stash・restore はしない**。`git worktree add .claude/worktrees/push-tmp origin/develop` → 自分の commit を `cherry-pick -x` → 生成物の検査（`npm run product -- gen` で差分なし・`check-datasets`）→ `git push origin push-tmp:develop` → worktree と枝を消す。共有ツリーは相手が片づいてから取り込む。

関連: [[feedback_deploy_discipline]]
