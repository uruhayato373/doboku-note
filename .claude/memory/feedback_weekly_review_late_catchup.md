---
name: feedback_weekly_review_late_catchup
description: 週次レビューの遅れ取り戻し・旧週削除の罠（他文書のリンク・対応済み照合・fetch-metrics の型停止・手順の省略）
metadata:
  node_type: memory
  type: feedback
  originSessionId: 14332f01-201f-4d57-b63d-622fdbf1b0de
  modified: 2026-11-01T09:40:42.682Z
---

実行主体（土曜のスケジュール済みタスク）は `workflows.md`。**落ちた週は運営者の指示で後日まとめて回してよい**。

**Why:** 遅れた週次を急ぐと、削除・起票・計測の確認を飛ばして develop を赤くするか台帳を汚す（2026-10-10）。
**How to apply:**
- **旧週のレビューを消す前に `git grep -n "<週>-review"`**（他文書からのリンク切れで develop が赤になった）。
- **トリアージ前に `.claude/todo/weekly.md` と対象ページの直近コミットを照合**（対応済み 2 件を重複起票した）。
- **材料（digest・事業窓）が欠けていたら fetch-metrics の publish 失敗を疑う**。型が新しい欄を知らないと ci-data が止める。直して `gh workflow run fetch-metrics.yml --ref develop`、run ログの ✗ は全部読む（1 つ直すと次が出る）。
- business-review の record は nextReviewDate が今日より後。note 確定前の月を含むスナップショットは確定日（翌月 2 日）以降。
- レビューに、その回で消したカードの ID を書いたら積む前に `node scripts/checks/check-project-task-refs.mjs`。
- 2 週分を同日に作っても保持は最新週だけ。前週の申し送りは次週へ同文転記か DN にしてから消す。完了済みで dispatch-log に無い DN は `SKIP_HANDOFF_EXTRACT=1` と理由をコミットに書く。
- **`check-weekly-review.mjs --week <週> --ref origin/develop` が未完 0 でも、スキルの手順を省いていないか自分で数える**（2026-11-01、照合・目視・校正学習を省いて「完了」と報告し、後から無料の序章 3 本が全文会員限定の実害が判明＝DN-0929）。
- backlog 検証の quality:audit:ci は、空き容量不足と Drive の取り寄せ待ち timeout で検査不成立になりやすい。土曜の収集が落ちた週は `~/Library/Logs/doboku-note/weekly-review.log` を読み、未取得と書く。
- サブエージェントに検索改善を任せると、`record --sha` に別の commit を渡したり 15-1 回避で常体にしたりする。SHA と文末は親が確かめる。

関連: [[feedback_gate_zero_coverage_false_pass]]・[[feedback_review_tasks_to_backlog]]
