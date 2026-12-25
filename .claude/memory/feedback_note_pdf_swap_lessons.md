---
name: feedback-note-pdf-swap-lessons
description: note の添付 PDF を差し替えるときの手順の置き場と、push 前に回すテスト（2026-12-26 に develop の検査を落とした）
metadata:
  type: feedback
---

2026-12-26、有料記事 8 本の添付 PDF を差し替えたとき、`magazine-pdf.json` の `previousSha256` を「直前の配布版」と読み違えて書き、テストを回さずに develop へ push して検査を落とした。正しくは「記事の直下に残る旧版」の値で、差し替えでは触らない。

**Why:** pre-commit は通ったが、版の指定と台帳の照合は単体テストだけが見ている。設定の JSON を変えただけでも、その欄を読むテストを回すまで正しいとは言えない。

**How to apply:** 手順は `magazine-to-pdf` スキルの「原稿を直した後」。`config/`・`magazine-pdf.json`・台帳を変えたら、`grep -l <欄の名前> tests/*.mjs` で出たテストを push の前に回す。完了の報告は、develop の検査の結果を見てから。ブラウザを使う処理が重ならなければ、承認済みの作業を時刻の予約で後ろへ回さず、その場で終わらせる。関連: [[reference_note_attach_daily_limit]]・[[feedback_deploy_discipline]]
