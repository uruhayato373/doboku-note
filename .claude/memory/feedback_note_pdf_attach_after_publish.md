---
name: feedback_note_pdf_attach_after_publish
description: PDF つきの note 有料記事は公開の後に添付する。--use-draft の公開は下書きの PDF カードを消す
metadata:
  node_type: memory
  type: feedback
  originSessionId: be386daf-0523-4eed-9649-eb515b9866bb
  modified: 2026-12-02T01:23:44.297Z
---

PDF を配る note 有料記事は「note-publish --commit で公開 → note-attach-file --commit（paidBoundary の記事は --boundary-regex に見出しを渡す）→ ライブ添付数 1 を確認」の順にする。下書きに添付してから `note-publish --use-draft --commit` すると本文の貼り直しで PDF カードが消え、公開 API の検証も添付を見ないので気づけない。

**Why:** 2026-12-02、測量士補・測量士午前の過去問PDF を約 1 時間 PDF なしで販売した（note-update-body --sync の dry-run が「live 本文の添付 0 件」で気づかせた）。直し方は DN-1357。
**How to apply:** 公開後に `note-attach-file --note <id> --file <pdf>`（probe）で「既存PDFカード=true」を見るまで完了と言わない。関連 [[feedback_note_article_three_set_dod]]・[[reference_note_update_body_gotchas]]。
