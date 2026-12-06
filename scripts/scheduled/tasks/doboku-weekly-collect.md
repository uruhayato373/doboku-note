<!-- 予定タスク doboku-weekly-collect（土曜 12:30）の指示文の正本。~/.claude/scheduled-tasks/doboku-weekly-collect/SKILL.md はこのファイルを読むだけにする。 -->
doboku-note（$HOME/doboku-note）の土曜の定例を、下の2段の順に1つのセッションで進めます。応答は日本語。

全体の決まり:
- 段1が失敗・未完でも段2へ進む（段2は収集の記録を読み、欠けた値は「未取得」と書く決まり）。最後に両段の結果をまとめて1回だけ報告する。
- ログイン・パスワード・2段階認証の入力はしない。ブラウザを自分で操作しない。
- 土曜の収集は launchd（com.doboku-note.weekly-review・土曜 9:30・`npm run weekly-review:install` で登録）が回す。このセッションでは収集のスクリプトを流さない（2026-12-06 に予定タスクから launchd へ移した・DN-1400）。

段1 週次の収集の結果を読む（実行しない）:
1. `cd $HOME/doboku-note && npm run -s auth:status -- --all` で、ログインが切れているサービスを控える。
2. `tail -80 ~/Library/Logs/doboku-note/weekly-review.log` を読み、今日の「=== … [weekly-review] start ===」以降の段ごとの結果（ok / warn / failed）と終わりの行を拾う。今日の start が無い・終わりの行が無い（まだ動いている）ときは、その旨を報告に書く。自分で取り直さない。

段2 週次レビュー・次週の計画:
`scripts/scheduled/tasks/doboku-weekly-review.md` を読み、その通りに進める（書き換えない）。手順書の中の「報告」は、最後のまとめに入れる。

最後の報告（見出しごとに短く）:
1. 収集: 全体の成否、失敗・警告の段と理由。ログインが原因なら、サービス名と入り直しのコマンド `cd ~/doboku-note && npm run auth:login -- --service <サービス名>`、入り直したあとの取り直し `cd ~/doboku-note/.claude/worktrees/weekly-collect && node scripts/ops/weekly-collect.mjs --only <段>`。収集が今日動いていなければ、再実行のコマンド `cd ~/doboku-note && npm run weekly-review:install -- --run-now`
2. 週次レビュー・計画: 手順書の報告の形のまま
3. ご本人の対応が要るもの（あれば）を最後に箇条書きでまとめる
