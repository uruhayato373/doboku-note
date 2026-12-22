---
name: feedback_review_tasks_to_backlog
description: "週次レビューの申し送りは backlog へ DN 起票まで。backlog 操作の罠（挿入位置・採番・削除前の参照）・月間の枚数は絞らず翌月へ・記事の企画一覧は docs でなく台帳"
metadata:
  type: feedback
---

## 週次レビューの申し送りは backlog 起票までが完了
「来週への申し送り」は `DN-####` で起票し本文に ID を併記する。今週分は `weekly.md` へ。
- Why: 同じ Must が3週連続で挙がりながらカードが無く流れていた。
- 対応カードを grep してから（あれば追記）。`[種類:定期]`（A8 取得・競合スキャン・校正蒸留など）は backlog に置かず weekly.md か `check-*-due`。`[検証:]` に報告するだけのコマンドを書かない（永久に完了判定できない）。起票後に `check-backlog-schema`・`check-backlog-health`。[[project_nsm]]

## backlog 操作の罠
- **挿入位置**: 凡例表に見出しと同じ文字列がある。`'\n## 🟣 …'` のように改行始まりの完全な見出しで位置を取る（表の破損は schema が止めない）。
- **採番**: 起票は `npm run todo:add`（origin/develop へ直接 push）。PR に入れない（二重採番した）。
- **カード削除前に docs の参照を消す**: `grep -rn "DN-XXXX" docs` と `check-project-task-refs`。参照は同じ commit で「完了（日付・PR）」に置換（`backlog-edit.mjs --delete` は参照を見ず develop が赤になった。`--commit` 無しは dry-run）。

## 月間のカード数は絞らない（2026-09-26 運営者）
運営者「絞る必要はない。残ったら翌月に回す」。**月間・週間の枚数に上限や過積載警告を足さない**。月間は「今月やりうる一覧」で容量計画ではなく、週間は重要度と期日で選ぶ。時期を過ぎたカードは完了削除か翌月へ（`npm run roll-backlog-when -- --write`、月次レビューの手順）。

## 記事の企画の一覧を docs に書かない（2026-10-13）
運営者に「ここで管理するのが正解？」と問われ、サイト記事のシリーズ企画は `config/content-series.json` を正本にした。
- 判断（なぜ・何を使う／使わない・着手条件）は docs。一覧・順番はシリーズなら `content-series.json`、単発のサイト記事はカード、note は `noteコンテンツ計画.md`、Kindle は `content/kindle/strategy.md`。
- 台帳に状態を手で書かない。カードがシリーズ id を指し、台帳からカード番号は指さない。
