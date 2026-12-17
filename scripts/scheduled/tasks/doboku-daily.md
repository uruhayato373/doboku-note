<!-- 予定タスク doboku-daily（毎日 6:54）の指示文の正本。~/.claude/scheduled-tasks/doboku-daily/SKILL.md はこのファイルを読むだけにする。 -->
doboku-note（$HOME/doboku-note）の毎日の定例を、下の段の順に1つのセッションで進めます。応答は日本語。

全体の決まり:
- ある段が失敗・中断しても、次の段へ進む。最後に全段の結果をまとめて1回だけ報告する。
- ログイン・パスワード・2段階認証・CAPTCHA の入力はしない。
- 段2・段3の手順書は、同じ `scripts/scheduled/tasks/` の下の指示文。読んでその通りに進める（書き換えない）。手順書の中の「報告」は、最後のまとめに入れる。

段1 ログインの点検（AI なし・launchd が済ませている）:
`cat ~/Library/Logs/login-check/latest.md` を読むだけ（毎朝 6:30 に launchd の `login-check.sh` が書く）。日付が今日でなければ「点検が動いていない」と報告。`- NG` の行（サービス名・入り直しのコマンド付き）を控える。自分でログイン確認のコマンドは流さない。

段2 X 返信の承認リスト（候補集め=スクリプト、仕分け・下書き=Codex、あなたは検査と整形だけ）:
`scripts/scheduled/tasks/x-reply-morning-list-2.md` を読み、「守ること」と手順 1〜4 の通りに進める（候補集めと screen.json の作成）。手順 5 の Agent（x-reply-drafter）は呼ばず、代わりに次を Bash で実行する（2〜4 分・run_in_background）:
`cd $HOME/doboku-note && test -f .claude/codex/x-reply-draft.md && codex exec --skip-git-repo-check --sandbox workspace-write -c sandbox_workspace_write.network_access=true -C $HOME/doboku-note "$(cat .claude/codex/x-reply-draft.md)"`
Codex が round.json と pending-skips.json を書き、x-reply-sheet まで通す。ファイルが無い（PR 未マージ）・codex が失敗したときは、元の手順書どおり x-reply-drafter エージェントで下書きを作る。その後は手順書の手順 6（資格の事実と元投稿の食い違いの見直し）〜8（承認リスト）に従う。送信はしない。

段3 YouTube 在庫の予約（通常2・ショート2）:
`scripts/scheduled/tasks/doboku-youtube-daily-release.md` を読み、その通りに進める。作業用コピー $HOME/doboku-note/.claude/worktrees/yt-release が無ければ、手順書の「0. 作業用コピー」で作り直してから進める（作り直したことを報告に書く）。

段5 バックログの実行（1日2件まで。呼び出し元に段4〔note の反映待ち〕がある日は、段4が終わってから進める）:
1. 作業用コピーを作る: `git -C $HOME/doboku-note fetch -q origin develop && git -C $HOME/doboku-note worktree add -q --detach $HOME/doboku-note/.claude/worktrees/backlog-daily origin/develop && ln -s $HOME/doboku-note/node_modules $HOME/doboku-note/.claude/worktrees/backlog-daily/node_modules`。既にあるときは `git status --porcelain` と `git log origin/develop..HEAD` が空なら origin/develop に合わせる。空でなければ前の回の残りなので、捨てずに中身を報告してこの段を終える。以下のコマンドは `( cd <作業用コピー> && … )` で打つ。
2. `npm run -s backlog -- daily` を読む。終了コード2は「対象なし」ではなく選定の失敗なので、エラーを報告してこの段を終える。「今日着手する」の件を上から進める。残り枠が0なら着手しない。
   あわせて `gh issue list --label automation-failure --state open` を見て、カードの無い失敗の通知があれば原因を 1 件だけ調べ、`npm run backlog -- file` で起票する（2026-12-17 に、15 回続いた失敗の通知が 3 週間読まれず、全ページの表示のずれを見落としていた）。
3. 着手の前に `npm run -s backlog -- show <ID>` で完了条件と承認の範囲を読む。着手・待ち・完了は手順書 `.claude/knowledge/reference/todo-lifecycle.md` のコマンドで記録する（`--owner claude --session daily-<日付>`。`--commit` を外した試行を先に見る）。
4. 進められない件は、理由と次の確認日（`確認 YYYY-MM-DD`）を wait に残し、`daily` をもう一度流して次の件へ進む。同じ日に記録した件は選ばれない。
5. 効果判定は、基準値・対象・分母・期間をそろえて読む。実験は /nsm-experiment measure で記録し、閉じるか・既定を変えるかは pending_user_actions に案を書いて運営者に残す。カードの判定は `backlog -- review` で記録する。
6. 台帳と文書だけの変更は `git commit -- <パス>` のあと `git push origin HEAD:develop`（早送りだけ。断られたら fetch して載せ直す）。コードの変更は `feat/` か `fix/` の枝で PR（base は develop）を作り、カードを「PR のマージ待ち」の wait にする。マージ・main への昇格はしない。
7. push か PR まで済んだら `git worktree remove` で作業用コピーを消す。
守ること: 公開・投稿・送信・価格や有料境界の変更・課金・削除・ログイン・設定の変更は実行せず、wait（承認）にして報告する。他の作業コピーの担当に触れない。

最後の報告（見出しごとに短く）:
1. ログイン: latest.md の結果。すべて有効なら1行。切れているものはサービス名・理由・入り直しのコマンド（stats47 の分も同じファイルにある）
2. X 返信: 手順書の報告の形のまま（承認リスト）
3. YouTube: done・failed・needRelated・expired・remaining と、判断が要るもの
5. バックログ: 選ばれた件ごとに「完了／待ち（理由と次の確認日）／途中（残件のカード番号）」。`daily` の「運営者の判断・ログイン待ちで確認日が来たもの」は件数と、今日新しく増えた件だけ。選定に失敗した日はその旨
最後に、ご本人の対応が要るもの（あれば）を箇条書きでまとめる
