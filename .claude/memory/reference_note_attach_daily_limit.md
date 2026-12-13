---
name: reference-note-attach-daily-limit
description: note のファイル添付は 1 日 90 回が目安（全セッション合算）。回数は note-attach-done.json で数える
metadata:
  type: reference
---

note の有料記事へのファイル添付は、スクリプトが 1 日 90 回で止める（`note-update-body --attach-daily-limit` の既定）。回数は全セッション合算で、`.claude/state/note-attach-done.json` の `at` を日付で数えると分かる。2026-12-11 は別の作業で 69 回使われた日に添付が失敗し、「1 日 10 回まで」と誤って記録した（2026-12-12 に訂正）。

**How to apply:** 添付が「ファイルカード未検出」で落ちたら、上限と決めつけずに当日の回数を数える。分冊 PDF の商品は、残り回数で全部添付できる日に公開する。関連: [[feedback_note_article_three_set_dod]]
