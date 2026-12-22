---
name: feedback_ig_pack_posted_json
description: "IG の状態記録と素材: 公開状態の正本は台帳・推測で状態ファイルを作らず現物を確認・配色も既存を目視。投稿は Muse キュー。失敗報告で即再投稿しない・リールとカルーセルを取り違えない・symlink の profile はログインを拾わない"
metadata:
  type: feedback
---

投稿は Muse 経由（2026-12-18〜・`content/sns/instagram/muse-queue/README.md`・`/ig-muse-queue`）。公開状態の正本は台帳で、公開の記録は `npm run registry -- record-instagram-posted`（旧パックの `posted.json`・`status.json` は写し。新しい素材フォルダへコピーしない）。Business Suite のブラウザ投稿・照合は削除済み。

## 状態ファイルや素材は、現物を確認してから作る
- 2026-06-25、既存の記録方式を調べず `status.json` を独自スキーマで新規作成し、「管理している json があるのでは／git 履歴は調べたか」と指摘された。同階層の既存ファイルと台帳を列挙して踏襲する。
- 同日、パックの配色をコードの `MGMT_COLORS`（別系統用）から推測して誤った。配色は既存の SVG を開いて `fill`/`stroke` を目視する。[[feedback_content_structure]]・[[project_svg_figure_governance]]

## 再発しうる失敗の型
- **公開の失敗報告で即リトライしない**: 「公開中」の表示でタイムアウトしても server 側で公開済みのことがある（2026-07-19）。重複投稿＝spam リスク。プロフィールの実体を確認してから。
- **リール≠カルーセル**: 同テーマのリールがあることはカルーセル削除の根拠にならない。削除・重複判定の前に型を確認する（2026-06-25 にカルーセルを消失させた）。型は `<video>` 要素の有無が確実。
- 生存確認は `/p/<shortcode>` の直接確認で行う（プロフィールグリッドは遅延ロードで全件載らず「削除済み」と誤判定する）。削除直後はキャッシュがあるので数秒後に再確認。
- **symlink した `.local` の worktree からブラウザを操作しない**: Chrome が symlink の user-data-dir を別プロファイル扱いし、ログインを拾えない。実体のあるメインから実行する。

関連: [[reference_note_status_reconciler]]・[[feedback_session_start_git_sync]]・[[feedback_workflow_orchestration_gotchas]]
