---
name: feedback_shell_fail_fast
description: "失敗時に次の Git・公開操作へ進めない（&&・exit 確認）・worktree 削除前は ancestor と status の両方・zsh の罠（path 変数・$var: 修飾子・空白で分けない）・大きな HTML は保存して数える"
metadata:
  type: feedback
---

Bash ツールのシェルは zsh。依存する処理は、失敗したら次へ進まない形にする。

## 失敗で止める
- **依存する Git 操作は別のツール呼び出しに分けて exit を確認**するか、`set -e`／`&&` でつなぐ。JSON の修復・マージは parse・件数維持・競合マーカー0を通してから Git へ（2026-10-10、件数 assert 失敗後も `git add` が走り未解消 JSON を stage）。`functions.exec` 内の順次 await も失敗後に続くので `exit_code` を見る。巨大な1行 JSON は `head` で短くならないので parse して確かめる。
- **外向き・取り消せない操作（公開・push・デプロイ）は直前の commit と検査に `&&`** でつなぎ、`git log -1` で commit を確認してから（pre-commit が止めたのに `;` で note を公開した）。
- **cd を含む連結は全体を `&&`**、または先に `[ -d <dir> ] || exit 1`（cd 失敗後に `;` で続けてメインの checkout を detached にした）。
- **枝を切り替える行は `&&` だけ**。切替後に `git branch --show-current` を確かめてから commit。自分の commit を外すのは `git reset --soft`／`git reset <commit> -- <path>`。**`reset --hard` は `git status` に自分以外の変更が無いときだけ**（2026-12-13、別セッションの未コミットを消した）。
- 止まる処理は手でつながず「exit 0 は最後の確認まで通ったとき」のスクリプトにする（後段の確認が旧版に緑を出して全体 exit 0 になった）。deploy は `npm run deploy:main`。background の exit 0 も出力を読む。

## 作業ツリーを消す前
`git merge-base --is-ancestor <HEAD> origin/develop` **と** `git status --porcelain` が空の両方を確かめて `&&` でつなぐ。何も commit していなくても ancestor は真になる（`todo-complete --commit` は git commit ではない。未 commit のカード削除を `--force` で消した）。`--force` は空を確かめた後だけ。refresh-indexes の後は生成物の差分も見る。

## zsh の罠
- 変数名 `path` は PATH と連動するので使わない（以降の git 等が command not found）。
- `$var:…` は修飾子（`:r` 等）に読まれる。`"${c}:refs/heads/main"`。起動確認は run の headSha と push した SHA の一致で見る（`check-shell-traps` フックが一部を止める）。
- **変数は空白で分かれない**（`cmd $IDS` は1引数。`for x in $VAR` も）。配列 `IDS=(a b c); cmd "${IDS[@]}"`。

## 大きな HTML は変数に入れて数えない
途中で切れて誤認する。`curl -o <file> -w '%{size_download}'` で保存し `</html>` を確かめてから数える。

関連: [[feedback_session_start_git_sync]]
