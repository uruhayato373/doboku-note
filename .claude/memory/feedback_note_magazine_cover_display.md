---
name: feedback_note_magazine_cover_display
description: "noteマガジン運営: カバーは共用前に一覧/ヘッダー/リンクカードの実表示を確認・URL反映は専用スクリプト・収録増はsnapshot再生成・新マガジンは実行系の配線チェックリスト"
metadata:
  type: feedback
---

## マガジンカバーを記事と共用する前に実表示を確認する
記事と同じ POP レイアウトでマガジンを試作し、表示面の既存調査を見ていなかった。
- 調査は `.claude/knowledge/design-system/note-cover-character-v5.md`「表示面と文言フィールド」（フル・一覧中央・狭いヘッダー・リンクカードの各サイズ）。
- PC のリンクカードは 220×150 の枠に cover 中央寄せで、1280×670 の左右が各約 148px 切れる（2026-09-28 実測）。1 つの寸法だけで安全と判定しない。
- **How to apply:** 既存調査と現行カードを読んでから固有の視覚階層を設計し、主商品名を狭いヘッダーとリンクカードの両方で読める位置に置く。原寸だけで完成判定しない。

## マガジン URL の本文反映は専用スクリプト（手で置換しない）
`node scripts/note/inject-magazine-url.cjs <persona> <マガジンURL>`（配下の全 article.md・冪等・旧文言も吸収）。
- **Why:** 手の `sed -i` は CRLF を壊した。
- **How to apply:** 本文の `{{...}}` は手で埋めず `scripts/note/` の対応スクリプトを探し、`note-essay-review-checklist.md` と publish-note を読む。一括置換が要るときも EOL を保つ手段を使う。frontmatter の `noteUrl:`/`noteId:` は対象外。プレースホルダーは単独行（[[feedback_note_cta_no_price_linkcard]]）。

## 収録を増やしたら同じ commit で snapshot を作り直す
`note-magazine-add-articles --commit` の後は `npm run verify-note-magazines -- --contents --json` で `data/note/magazines.json` を更新して commit し、`check-magazine-membership` を緑にする。
- **Why:** 直し忘れで CI が赤になり無関係な PR まで落ちた（2026-09-24）。ライブの収録数は snapshot 経由でしか CI に見えない。
- SoT の件数表記（`note-magazines.ts`）が変わる場合も同 commit。[[feedback_session_start_git_sync]]

## 新マガジンは note-magazines.ts の登録だけでは配線されない
2級の想定工事バンクは dir 名に「経験記述」が無く、字数チェックを 36 本素通りした（2026-07-01）。
- チェックリストの正本は `src/lib/note-magazines.ts` のコメント（cover 定義・`config/sales-product-map.json`・keiken 系の字数ツール探索フィルタ・Generator/Evaluator の対応型・`/doc-sync`）。
- keiken の漏れは `check-magazine-wiring.mjs` と `keiken-charcount.mjs --staged --strict` が pre-commit で止める。それ以外の項目は人が確認する。[[feedback_gate_zero_coverage_false_pass]]
