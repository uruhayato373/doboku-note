---
name: reference_note_hashtag_cap_30
description: note のハッシュタグ上限は 30（2026-12-03 に 99 から下がった）。超えると投稿・更新が画面に何も出ずに保存されない
metadata:
  node_type: memory
  type: reference
  originSessionId: e01165d7-49e8-4d4c-9088-b719c538db83
  modified: 2026-12-03T12:29:06.753Z
---

2026-12-03、note が 1 記事のハッシュタグの上限を 99 から 30 へ下げていた。保存の API `PUT /api/v1/text_notes/<id>` が 422「1つの記事につき、ハッシュタグは30個までのみ登録できます」を返す。画面にはエラーが出ず、「投稿する」「更新する」を押しても公開の画面に残るだけ。

- 見分け方: Playwright で `page.on('response')` を張り、PUT の 4xx の本文を読む（画面・スクショでは分からない）
- 上限・下限の正本は `scripts/lib/note-tag-plan.mjs` の `NOTE_TAG_CAP`（30）と `NOTE_TAG_MIN`（20）
- 既存の原稿 1,125 本は 90〜99 個のまま。公開済み記事の本文・価格を更新するときも、タグごと保存されて 422 になる可能性がある（未確認）
- 同じ日に、公開後の検査が公開 API の not_found を「本文 0 字・破損なし」と読んで偽成功を通した。not_found は取得失敗として扱う（[[feedback_note_article_three_set_dod]]）

**並び順は選べない（2026-12-22 実測）**: note は公開ページと公開 API のタグを利用数の多い順に並べる（記事 1 本・30 個すべてで降順を確認）。`hashtags.txt` の先頭に置いても表示の先頭には来ない。順序を条件にした実験は組まない（EXP-082）。タグの差分は週次の note 同期が自動で反映するので、反映の承認を聞く前に公開 API で今のタグを読む。
