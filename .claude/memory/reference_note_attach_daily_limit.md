---
name: reference-note-attach-daily-limit
description: note のファイル添付は 1 日 90 回が目安（全セッション合算）。回数は note-attach-done.json で数える
metadata:
  type: reference
---

note の有料記事へのファイル添付は、スクリプトが 1 日 90 回で止める（`note-update-body --attach-daily-limit` の既定）。回数は全セッション合算で、`.claude/state/note-attach-done.json` の `at` を日付で数えると分かる。2026-12-11 は別の作業で 69 回使われた日に添付が失敗し、「1 日 10 回まで」と誤って記録した（2026-12-12 に訂正）。

**How to apply:** 添付が「ファイルカード未検出」で落ちたら、上限と決めつけずに当日の回数を数える。分冊 PDF の商品は、残り回数で全部添付できる日に公開する。関連: [[feedback_note_article_three_set_dod]]

2026-12-25: 上限に当たっていた主因は、週次の同期が数行の直しでも全文を貼り直し、同じ PDF を毎回上げ直していたこと。文の書き換えと段落の追加だけの記事は部分更新（note-patch-body）に自動で回るようにした（PR 2103）。**How to apply:** 「添付の上限で翌日」と報告する前に `note-sync-routine --dry-run` で、部分更新で足りないかを見る。公開直後に編集画面を開き直すと、同じ中身の下書きの印が残る。
