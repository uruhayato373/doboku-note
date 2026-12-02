---
name: feedback_session_start_git_sync
description: "着手前にgit fetchでorigin遅れ確認。未push先行のdevelopからPRを切らない・commitをgrepに通さない・worktree削除はpush確認後／複数Claudeセッションが同じ作業ツリー・.gitで並行するのが常態。reflog/develop/未コミットが勝手に動くのは正常。pathspec commit・staged確認・復元禁止・push前の巻き込み確認"
metadata:
  type: feedback
---

着手前に `git fetch -q origin && git log --oneline main..origin/main | head` で **origin との遅れ（behind）** を必ず確認する。ブランチ名の確認（CLAUDE.md 原則1）だけでは不十分。

**Why（遅れ）:** worktree 分離・複数セッション常態（commit `7cb6d655f`）＋ CI が deploy で main に自動マージするため、ローカル main が origin/main から数十コミット遅れるのが高頻度。2026-06-11、ローカル main が **43 コミット遅れ**（祖先 `adfbf02b4`）なのに pull せず作業し、origin が既に正しく完了していた「note 模範論文5マガジンの公開配線・R08二記事化」を古いツリー上で劣化版で重複させた。

**How to apply（遅れ）:** (1) 作業開始時、特に content/SoT 編集前に fetch + behind 確認。(2) 遅れていれば pull/reset で origin に追従してから着手（勝手な reset はユーザー確認後）。(3) **古いベース上のコミットを push しない**。(4) note の公開状態は origin/main の `note-magazines.ts` が真実源で、ローカルが古いと古い前提で誤判断する。

## 未push先行の develop から feature を切ると PR squash が巻き込む
ローカル develop が origin/develop より先行（未push commit）している状態で feature を切り PR を作ると、**squash マージが未push の全コミットを1つに圧縮して origin に載せる**（2026-06-03 PR #235: カード幅2ファイルのつもりが他セッションの content 11件＝69ファイル/3261行を「カード幅修正」名で squash）。
- feature を切る前に `git rev-list --count origin/develop..develop` で先行数を確認（0でなければ混入）。
- 分岐した develop の整合に **`git reset --hard` 禁止**（別セッションの未push commit を失う）。`git stash`→`git merge origin/develop`→`pop`（更新対象と未コミットの重複を `comm -12` で事前検証）。
- `gh pr merge` の「fatal: Not possible to fast-forward」は GitHub 側成功・ローカル更新だけ失敗のことがある。origin/develop を実査して判定。
- 本番昇格はローカルを触らず origin ref 同士の ff push（`git push origin <develop-sha>:refs/heads/main`、ff可能を merge-base で確認）。詳細は [[feedback_deploy_discipline]]、共有ツリー競合は [[feedback_session_start_git_sync]]。

## commit を grep に通すと失敗が見えず、後片付けで作業を失う
`git commit ... 2>&1 | grep "✗"` はパイプの終了コードが grep のものになり、pre-commit が止めても先へ進む。2026-09-27、売上取り込み（sales-log.json）の commit が check-backlog-schema で止まったまま、同じ行の `; git worktree remove --force` で作業ツリーを消した。`git add` 済みだったので `git fsck --unreachable` の dangling blob から `git cat-file -p <blob> > file` で回復。
- commit の成否は `git log --oneline -1` で自分の件名が出るかで確かめる。
- worktree 削除は push 成功を確認した別コマンドで `&&` でつなぐ（`;` 禁止）。

## 並行セッションgit（旧 feedback_multi_session_concurrent_git）

doboku-note では**複数の Claude Code セッションが同じワークツリー・同じ `.git` で並行作業（commit 含む）するのが常態**（ユーザー確認済み 2026-06-11）。驚かず・事故らず動く。共有 index / HEAD は作業ツリー単位なので、次の事故が起きる。

- **共有 index 汚染**: 並行側が `git add -A` した直後に自分が `git commit` すると相手の staged ごと commit する（2026-05-29 affiliate コミット 0de02a7b4 が note カバー約100件を巻き込み）。逆に自分の大量生成物も相手の `git add -A` に sweep される（2026-04-29 SNS 画像140ファイルが「90番ドラフト」commit 35d3edb3 に混入）。
- **HEAD churn**: 並行 `git checkout -b` / `checkout` で作業ツリーのブランチが切り替わり、自分の commit が意図しないブランチに乗る。
- **`git add` 明示指定でも混入する**: 2026-05-19、`docs/reference/*.md` 20件の commit に `.local/r2/posts/...r8-essay-theme-*` 8件・`src/config/*.json` 5件など計37 files が混入（原因未特定。push 済みで force-push 回避）。2026-06-25・06-01 にも「`git add <paths>` + `git diff --cached` 確認の直後、commit までの一瞬に別セッションが stage」で混入。**競合の窓は確認と commit の間**。確認結果は commit 時点の index を保証しない。

**Why:** 2026-06-11、私が「並行エージェントの干渉」「私の操作」と二転三転して誤帰属した事象の真因は別セッションの同一 `.git` への commit だった（私がターン間で完全停止していた 10:35:55 に develop が eff5266c1→7d2e5b364 に進んだ）。`.git/logs/HEAD` はその `.git` を使う全プロセスの HEAD 移動を混在記録するので、reflog に出ても自分が実行したとは限らない。別エージェントの正当な変更を「想定外の diff」と誤解して `git checkout`/`restore` で復元すると成果を破壊する（create-svg/SKILL.md の変更を消失させた実例）。

**How to apply:**
- **驚かない・切り分ける**: reflog・develop 先頭・未コミットが自分と無関係に動くのは正常。原因は「自分のツール呼び出し履歴に該当 git コマンドがあるか」「committer 時刻」「`.git/logs/HEAD` 生ログ（`<old> <new> <committer> <email> <unix-ts> <tz>\t<msg>`）」で見る。
- **pathspec commit 厳守**: `git commit -m "..." -- <pathspec>`（`-m` は `--` の前）。bare `git commit` / `git add -A` / `git add .` 禁止。`src/app/docs/[...slug]/page.tsx` はグロブ文字を含むので `--literal-pathspecs` か `:(literal)` を付ける。pathspec commit では pre-commit が書き換えた内容（dateModified 等）が index に入らず古い版が残るので、post-commit（`scripts/sync-index-after-commit.mjs`）が HEAD に揃える。フックが古くて `MM` が残ったら `git reset -q -- <path>`（2026-10-06）。
- **commit 前に `git diff --cached --name-only` で staged 一覧を確認**（5ファイル以上・ディレクトリ単位 add・並行稼働中は必須。単一ファイルは省略可）。想定外は `git restore --staged <file>`。
- **他セッションの変更は触らない**: 想定外の diff は無視してそのまま残す。自分の産物以外を `checkout --`/`restore` で復元しない。
- **片付けの restore は自分の差分ファイルを名指しする**: 共有ツリーで編集して worktree へ移したあとの片付けに `git diff --name-only | xargs git restore --` を使わない。worktree へ移した patch（`grep '^diff --git' <patch>`）のファイルだけを `git restore -- <path>…` で戻す。2026-10-24、共有ツリーで別セッション（週次レビューとCI）が途中で develop へ切り替えていたのに気づかず、diff 全件を restore して相手の未コミット編集を消した可能性を作った（相手に確かめ、このときは消えたものは無かった）。片付けの前に `git branch --show-current` と `git status` で、自分が始めたときと状態が同じかも見る。
- **重要ファイルは編集即 commit**（5分以内）。大量生成は生成完了直後に commit。追跡性が失われたら `git commit --allow-empty -m "説明"` で後追い記録。
- **push 前に `git log origin/develop..HEAD`** で自分以外のコミットが混ざっていないか確認・報告。develop の前進と「巻き込み push」（別セッションがローカル develop を進め、その上に commit→push で全未push分が上がる）は git の正常動作。
- **ブランチ操作前に `git branch --show-current`**。checkout は最小限（往復が無関係ファイルの mtime/EOL を揺らし modified に見せる＝内容差分ゼロなら `numstat` 空で確認、`checkout --` で正規化可）。
- **同期の `merge --ff-only` は「develop のときだけ」を条件にする**: `git branch --show-current` を同じコマンドで表示するだけでは止まらない。2026-10-25、PR のマージ後に `git branch --show-current && git fetch && git merge --ff-only origin/develop` を流したら、1 分前に別セッション（図表の品質改善）が共有ツリーを `feat/dn-0850-*` へ切り替えていて、相手の feature ブランチを develop の 2 commit ぶん進めた（未コミットとの重なりは無く、相手に知らせて触らずに残した）。手元の develop を進めるだけなら HEAD に触れない `git fetch origin develop:develop`（develop がどこにも checkout されていないとき）を使い、checkout 中の develop を進めるときは `[ "$(git branch --show-current)" = develop ] && git merge --ff-only origin/develop` にする。
- **feature ブランチは共有ツリーで `checkout -b` しない**。先に `ListAgents` で並行セッションを確認し、いれば `git worktree add .claude/worktrees/<name> -b <branch> origin/develop`。2026-09-24、共有ツリーで feature へ切替中に別セッション（「Git同期」2本）が共通方針の再配布コミットを私の feature ブランチへ積んだ。復旧は worktree で cherry-pick→PR、共有ツリーを develop に戻し相手のコミットを同 SHA のまま `merge --ff-only`（push は相手に任せた）。2026-06-01 には売上ログツールを feature に切った直後に並行の note コミットが乗って融合（ff-merge で develop に巻き取り・履歴整形しない）。
- **特定ブランチへ確実に載せる plumbing**: 一時 `GIT_INDEX_FILE` に `git read-tree <base>` → `git update-index --cacheinfo <mode>,<blob>,<path>` → `git write-tree` → `git commit-tree` → `git update-ref <ref> <new> <expected-old>`（旧値ガードで原子的。並行が動かしていたら fail）。作業ツリー・共有 index・フックに触れない。
- **worktree へ Bash の `cd` で入らない**: `cd` するとセッションの作業ディレクトリそのものが移り、以降の相対パス（自分の Read/Write とサブエージェントの書き込み）がそちらを指す（2026-10-08 に書籍の追記が PR 用 worktree に入り、同日の段階1でも作業ディレクトリが 4 回入れ替わった）。worktree の作業は `git -C <絶対パス>` と絶対パスで行い、どうしても `cd` が要るときは同じコマンドのサブシェル `( cd <dir> && … )` に閉じる。
- **隔離 worktree は node_modules が無いので pre-commit が落ちる**。フックが要る commit は主ツリーで pathspec 限定。worktree に node_modules/.local を symlink すればフック/ブラウザが動く（symlink は worktree remove が安全に外す）。最安全は develop を別 worktree に分離（`git worktree add <dir> develop`→編集→pathspec commit→`push origin develop:develop`→`worktree remove`）。
- **develop は秒単位で動く共有ブランチ**。並行稼働中の履歴是正（reset/rebase）は futile かつ危険。内容が載っていれば良しとし、履歴整形は全エージェント idle 時に。アフィリ等のコード変更は並行バッチが落ち着いてから単独実行する。
- 真実源は CLAUDE.md §10。関連: [[feedback_session_start_git_sync]] [[feedback_session_start_git_sync]]

## カードの着手記録は PR に入れず develop へ直接 commit する
2026-10-20 に拡張性のカード 15 枚を PR で並行して進めたとき、1 本目の PR に `todo:claim` の変更（backlog の [進行中]・todo-claims.json）を入れたため、後から develop に積んだ他のカードの着手記録と todo-claims.json で 2 回衝突した。
- **How to apply:** 着手記録は main checkout の develop で `todo:claim` → pathspec commit → push し、PR のブランチには実装だけを入れる。完了（`todo:complete`）も PR のマージ後に develop で行う。

## 他セッションの未コミットで取り込めないときの push（2026-11-28）

共有の作業ツリーに別セッションの未コミット（`.claude/memory/MEMORY.md` など）があり、`git merge origin/develop` が「上書きされる」で止まった。stash・restore はしない（他人の作業を壊す）。

**How to apply:** `git worktree add .claude/worktrees/push-tmp origin/develop` → 自分のコミットを 1 つずつ `cherry-pick -x` → 生成物の検査（`npm run product -- gen` 後に差分なし・`check-datasets`）→ `git push origin push-tmp:develop` → worktree と枝を消す。共有ツリーの develop は、相手の未コミットが片づいてから取り込む。
