---
name: feedback_shell_fail_fast
description: "複数段階のマージやJSON修復は失敗時に次のGit操作へ進めない"
metadata:
  type: feedback
---

2026-10-10、Drive台帳の3-way統合で件数assertが失敗した後も、同じシェルの後続git addが実行され、未解消JSONをstageした。pre-commitが拒否し、不正なコミットは作られなかった。統合を修正してから再実行した。

依存する処理は別ツール呼出しに分けてexit codeを確認する。functions.exec内で順にawaitするだけでは失敗後も次の呼出しへ進むため、結果のexit_codeが0かを明示的に検査し、失敗時は後続のGit操作を呼ばない。シェル内で続ける必要がある場合は `set -e` を付け、JSONのparse・既存件数維持・競合マーカー0を通してからGit操作へ進む。`head` は巨大な1行JSONを短くしないため、台帳差分はparse後のキー・件数・変更行で確認する。

## zsh で変数名 path を使わない（2026-10-22）
zsh の `path` は PATH と連動する配列なので、`for f in ...; do path=${f%%:*}; ...` と書くと PATH が壊れ、後続の git・cut が command not found になる（何も実行されずに終わる）。ループの変数は `p`・`file` などにする。

## 作業ツリーは push を確かめてから消す（2026-10-22）
サブシェルで rebase が「未ステージの変更」で失敗したのに、外側で続けて `git worktree remove --force` を実行し、push していないコミット 2 つを作業ツリーごと失いかけた（ハッシュから取り戻した）。消す前に必ず `git merge-base --is-ancestor <作業ツリーの HEAD> origin/develop` を通し、その成否で `&&` につなぐ。refresh-indexes の後は生成物（src/config/*.json）が変わっていないかも見る。

## ancestor の確認は「何も commit していない」ときも通る（2026-10-23）
`todo-complete --commit`（完了処理の実行で、git commit はしない）の後に ancestor 確認 → `git worktree remove --force` とつなぎ、未 commit のカード削除を作業ツリーごと消した。HEAD が origin/develop のままなら ancestor は必ず真になる。消す前は ancestor に加えて `git status --porcelain` が空であることも確かめ、`--force` は空を確かめた後だけ使う。

## 外向きの操作は commit の成否に && でつなぐ（2026-10-28）
note の無料記事の下書きを commit してから公開する手順を `git commit … ; git push … ; node scripts/note/note-publish.mjs --commit` と `;` でつなぎ、pre-commit が止めた（記事カタログの stage 漏れ）のに公開まで進んだ。中身は検査済みで実害は無かったが、検査の止めを素通りして取り消しの効かない操作をした。note の公開・push・デプロイのような外向きの操作は、直前の commit と検査に `&&` でつなぎ、`git log -1` で commit ができたことを確かめてから実行する。

## zsh で `$var:…` と書かない（2026-11-02）
`git push origin $c:refs/heads/main` を zsh が `$c:r`（拡張子を外す修飾子）と読み、`d4894…efs/heads/main does not match any` で main への push が失敗した。直後の「デプロイが起動したか」の確認も前回の run に一致して、成功に見えた。変数の後ろに `:` が続くときは `"${c}:refs/heads/main"` と波括弧で囲む。起動の確認は、run の headSha と今 push した SHA の一致で見る。

## 連結した確認は失敗の後も緑を出す（2026-11-05）
main への push を `$C:refs/heads/main` と書いたら、zsh が `:r` を修飾子として読んで失敗した。同じコマンドの後段の本番確認が旧版に対して緑を出し、全体は exit 0 で終わった。止まる処理は手でつながず、スクリプトにして「exit 0 は最後の確認まで通ったとき」にする。deploy は `npm run deploy:main`。`$変数:文字` と main への直接 push は `check-shell-traps` フックが止める（tests/agent-hooks.test.mjs・tests/deploy-main.test.mjs）。バックグラウンドの完了通知が exit 0 でも、結果は出力を読んで確かめる。

## 失敗した cd の後に `;` で続けない（2026-11-19）
YouTube の毎日の予約で `( cd <worktree> && git fetch && s=$(git status …); if [ -z "$s" ]; then git checkout --detach origin/develop; fi )` と書いた。worktree が消えていて cd が失敗したのに、`;` の後の if が s を空と読み、メインのチェックアウトを detached にした（同じコミットだったので `git checkout develop` で戻した）。cd を含む連結は全体を `&&` でつなぐか、先に `[ -d <dir> ] || exit 1` を置く。

## 大きな HTML を変数に入れて数えない（2026-11-22）
デプロイ後の本番確認で `h=$(curl …); echo "$h" | grep -o … | wc -l` と数えたら、1.5MB の過去問ページが途中で切れて読め、「右の欄が無い・本文の広告が 6 枠」と誤認しかけた（ファイルに保存すると `</html>` まであり、17 枠・右の欄もあった）。本番の HTML は `curl -o <file> -w '%{size_download}'` で保存し、`</html>` の有無を見てから数える。

## zsh は変数を空白で分けない（2026-11-28）

Bash ツールのシェルは zsh。`IDS="a b c"; cmd $IDS` は 1 つの引数 "a b c" として渡る（bash と違う）。Kindle 58 冊の作り直しが「0 冊」で終わり、cherry-pick も 3 件をまとめた 1 引数で失敗した。

**How to apply:** 複数の値は配列 `IDS=(a b c); cmd "${IDS[@]}"` で渡すか、1 行ずつ書く。`for x in $VAR` も分かれない。

## 枝の切り替えは ; でつながない・共有の作業ツリーで reset --hard しない（2026-12-13）

`git switch develop && git pull; git commit …; git switch fix` を 1 行で流し、switch が「未コミットの変更が上書きされる」で失敗したのに `;` で commit が走り、修正 PR の枝に台帳の commit が載った（push 前に気づいた）。さらにその commit を外すため `git reset --hard` し、別セッションの未コミット（MEMORY.md の 1 行・品質レポート 2 本）を消した（索引の行はセッション開始時の写しから、レポートは同じ検査で作り直した）。
**How to apply:** 枝を切り替える行は `&&` だけでつなぎ、切り替えの後に `git branch --show-current` を確かめてから commit する。自分の commit を外すのは `git reset --soft`／`git reset <commit> -- <path>` に限り、`--hard` は `git status` に自分以外の変更が無いときだけ。関連 [[feedback_session_start_git_sync]]
