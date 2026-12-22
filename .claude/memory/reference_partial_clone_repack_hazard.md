---
name: reference_partial_clone_repack_hazard
description: git の重い/壊れる操作の罠。blob:none partial clone の log/rev-list/repack -a、gc --prune=now 中の commit 破損、push を失敗しうる手順に ; で繋がない・zsh の単語分割、突然の shallow、not our ref、日付を git 履歴から導出しない（frontmatter が真実源）
metadata:
  node_type: memory
  type: reference
  originSessionId: dbedeb81-cdb5-44da-b970-0513ad32e184
  modified: 2026-10-06T11:35:29.325Z
---

ローカル `.git` は **`blob:none` の partial clone**。**CPU 1% のまま進まないコマンドは、たいてい過去の blob を DL している。**

## blob を取りに行くコマンド
- `git log --numstat` / `--stat` / `-p` / `-M`: 差分のために過去の blob を取る（2026-10-10、`.git` が 1.3→2.6GiB）。容量や履歴の調査は `git count-objects -vH`・`git log --format=…`・`git rev-list --count` だけ。
- `git log --name-status -M`: 非厳密リネーム検出で全 blob を落とす（969MB→7GB）。`-M100%` なら OID 比較で済む。`GIT_NO_LAZY_FETCH=1` で完走すれば blob を読んでいない証明。
- `git rev-list --objects --all`: 必ず **`--missing=allow-any`** を付ける。

## `git repack -a -d` は到達可能な commit を落とすことがある
2026-08-21、12→6.5GiB に縮んだが到達可能な commit 21 個が読めなくなった（`Failed to traverse parents`）。`-a` 無しの自動 gc では起きていない。**危ないのは `-a`**。それでもやるなら:
1. 未 push を `git bundle create <外部>/x.bundle origin/develop..develop`
2. **repack 前に** `git cat-file --batch-all-objects --batch-check` を保存（元から欠損との切り分け）
3. `git repack -a -d` → **必ず** `git fsck --connectivity-only --no-dangling`
4. 欠損 sha は `git cat-file -t <sha>` で promisor 経路から取り戻す（`git fetch origin <sha>` は失敗する）
5. `git reflog expire --stale-fix --all`・`git read-tree HEAD`
6. 合格: `git rev-list --all --count` が fatal 無し・fsck error 0・古い blob が読める

## `git gc --prune=now` 中の commit は tree が欠損する（2026-07-27）
走査後に作ったオブジェクトが「到達不能」と削除される。commit は成功したように見えて `unable to read tree`。
- 復旧: gc/prune を kill → 編集ファイルを退避 → `git reset --mixed <親>` → 同じ内容で commit し直す（同じハッシュで書き直され直る）→ `git fsck` clean で push。
- 予防: gc は前景で完走させ、その間 git 操作をしない。並行セッションの不在を先に確認する（[[feedback_session_start_git_sync]]）。

## push を失敗しうる手順に `;` で繋がない（2026-10-06 に 3 回）
- zsh は未クォート変数を単語分割しない: `git cherry-pick $C` が 1 引数になり失敗（SHA は直書きか `${=C}`）。
- 失敗の後の `;` や `| tail` 経由の `&&` で force push が走り、head＝base になった PR が自動で閉じた（`gh pr reopen`）。commit が lint で止まったのに載せ直しへ進んだ例もある。
- **How to apply:** 載せ直しは `node scripts/ops/replay-onto-develop.mjs <sha...> [--push]`。載せ直し・検証・push は別の呼び出しに分け、commit の成功（rc=0 と新しい sha）を確かめてから。push 前に元の範囲と同じパッチかを見る。作業ツリーに他人の変更があるときは `git reset --keep`＋`cherry-pick`（stash は共有）。空の cherry-pick が残ったら `--quit`（`--abort`/`--skip` は reset を伴う）。

## 突然の shallow で「unrelated histories」（2026-10-09）
共有の `.git/shallow` に 1 行書かれていた（作った操作は未特定）。merge/rebase がこれで止まったら `git rev-parse --is-shallow-repository` を見る。`git cat-file -p` の parent が手元にあれば履歴は無事。`git fetch --unshallow origin <branch>` で直る。ファイルを手で消さない・履歴の作り直しや force push で直そうとしない。

## `not our ref <sha>` / `unable to read`
手元に無い blob をサーバが配らない。ref が指すなら消えたリモートブランチの追跡 ref（`git fetch --prune`）。参照が無ければ index に外から入った entry を疑う（[[reference_hook_env_leaks_into_tests]]）。

## SSH の Permission denied が断続的
鍵を疑う前に githubstatus.com を見る。partial clone は読み取りにも SSH を使う。push は `git -c 'credential.helper=!gh auth git-credential' push https://github.com/<owner>/<repo>.git develop` で通る。

## 記事の日付は frontmatter が真実源（git log 由来にしない）
`created` / `dateModified` を pre-commit が書き、`check-mdx-dates` が検査する（2026-08-22 に反転）。
- **Why:** git 由来はリネーム・移行・squash で全ページの日付が黙って動き（全記事の dateModified が巻き戻った）、ビルドが全履歴を要求する。公開する出力をリポジトリ基盤（履歴・mtime・ブランチ）から導出せず、commit 時に書き込む。
- gray-matter は裸の日付を `Date` にする → `.slice(0, 10)`。
- 日付ロジックを差し替えるときは、frontmatter を未コミットのまま旧（git 由来）と新を同じツリーで走らせて diff できる（旧実装は `git show HEAD:<path>` を同じディレクトリに置く）。

関連: [[reference_shared_worktree_autostash_hazard]] / [[project_asset_audience_routing]] / [[reference_quality_audit_system]]

※ Git Bash で PowerShell の here-string `@'…'@` を使うと `@` がコミット文に混入する。複数行は `git commit -F`。
