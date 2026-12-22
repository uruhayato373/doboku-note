---
name: feedback_note_article_three_set_dod
description: "note記事1本の完成物=article.md+カバー+hashtags.txtの3点セット。公開前は代理指標でなく実不変条件を検証・公開バッチのfail=0は偽成功しうる(noteId実在照合)・ライブ反映済み判定は末尾まで照合／PDF つきの note 有料記事は公開の後に添付する"
metadata:
  type: feedback
---

## 完成物は 3 点セット
`article.md`（frontmatter の `cover:` 必須）＋カバー＋`hashtags.txt`。定義とゲートは content-principles.md §14-d（`check-note-3set`）。タグは 30 個まで（[[reference_note_hashtag_cap_30]]）。級を合わせる（`#監理技術者` は 1級用で 2級には付けない）。X は別系統（[[feedback_x_suspension_guardrail]]）。
- **Why:** 2026-06-03、本文だけを完了条件にしてカバーとタグを漏らした（frontmatter に `cover:` を書いて「カバー済」と錯覚）。
- **How to apply:** 着手前に 3 点を成果物として宣言する。[[feedback_gate_zero_coverage_false_pass]]

## 公開前は代理指標でなく実不変条件を検証
- **Why:** 2026-06-03、`ls img/ | wc -l` で図が揃っていると判定して参照名のズレ・欠落を見落とし、ファクトチェックを任意扱いにして数値の誤り（合格者数・年収・図と本文の番号ズレ）を放置しかけた。
- **How to apply:** 公開前に必ず `/note-prepublish-review`（画像は参照名→実在の突合、数値は内部 DB と突合）。自分が作った・直した図も自己申告せず再監査する。[[feedback_exam_pdf_cross_reference]]・[[feedback_verify_your_excuses]]

## 公開バッチの `fail=0` は偽成功しうる（幻 noteId）
2026-06-30、公開未完了の 6 本が fail=0 のまま `published` と noteId を書き戻された（API は 404）。今は `note-publish-magazine` が即時公開分の noteId を実在照合する（予約分は見ない）。完了報告の前に `npm run verify-note-status`。幻 id は frontmatter の noteUrl/noteId/notePublishedAt を空に戻して再公開する。[[project_civil1_flagship_pack]]

## 「ライブ反映済み」は末尾・画像数・見出しまで照合
2026-09-23、冒頭の新文言だけ見て台帳に記録し、末尾の著者紹介と注意書きが欠けたままだった。台帳が in-sync になると誰も気づかない。
- 記録前に `node scripts/checks/check-note-live-headings.mjs <path>` と全段落の照合。取得できない（is_limited）記事は記録しない。[[reference_note_update_body_gotchas]]・[[reference_note_publish_price_field]]

## PDF は公開の後に添付
順序は `note-publish --commit` → `note-attach-file --commit`（paidBoundary の記事は `--boundary-regex`）→ ライブの添付を確認。下書きに添付して `--use-draft` で公開すると、本文の貼り直しで PDF が消え、公開 API の検証では気づけない。
- **Why:** 2026-12-02、約 1 時間 PDF なしで販売した（DN-1357。今は添付のある下書きの再利用は ABORT する）。
- **How to apply:** `note-attach-file --note <id> --file <pdf>`（probe）で「既存PDFカード=true」を見るまで完了と言わない。
