# 予定タスクの指示文

Claude アプリの予定タスク（`~/.claude/scheduled-tasks/<名前>/SKILL.md`）が実行する指示文の正本。SKILL.md は「このファイルを読んでその通りに進める」だけにし、手順はここで直して PR で develop に入れる。

| ファイル | 誰が読むか |
|---|---|
| doboku-daily.md | 予定タスク doboku-daily（毎日 6:54） |
| x-reply-morning-list-2.md | doboku-daily の段2 |
| doboku-youtube-daily-release.md | doboku-daily の段3 |
| doboku-weekly-collect.md | 予定タスク doboku-weekly-collect（土曜 12:30。収集は launchd の weekly-review.sh が 9:30 に済ませる） |
| doboku-weekly-review.md | doboku-weekly-collect の段2 |
| doboku-monthly-review.md | 予定タスク doboku-monthly-review（毎週土曜 15:31・期限の来た月だけ回す） |

- パスは `$HOME/doboku-note` かリポジトリ相対で書く（Mac ごとのユーザー名を書かない）。
- 案内する `npm run` と `node <パス>` の実在は `npm run check-command-guidance` が見る。
- 予定タスクの時刻・有効無効は Claude アプリが持つ。変えたら上の表も直す。
