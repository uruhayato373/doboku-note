---
name: project_kindle_publishing_launch
description: "Kindle 出版の正本の場所と再発した罠（KDP の作成数の上限・本棚突合・重複発番・EPUB 生成の系統バグ）。方針は content/kindle/strategy.md、状態は config/products.json"
metadata:
  type: project
---

## 正本
- 方針・巻の構成・公開の期限・提出手順: `content/kindle/strategy.md`（提出の上限は週の作成数で運用）。分冊と併売の決定は [[project_kindle_price_cap_split]]
- 状態・ASIN・価格・版: `config/products.json`（channel kindle・管理画面「販売状態 → Kindle」）。ASIN の台帳はここだけ
- 制作物: `content/kindle/books/{id}/`。配布物の正本は private R2 `kindle/dist/`（`scripts/kindle-dist/README.md`）
- 役割: kindle-book-composer（構成・前付け）/ kindle-book-qa（監査）/ kdp-operator（提出・台帳）。スキル `/kindle-build`・`/kdp-publish`
- 提出・価格変更・販売停止は 1 冊ずつ運営者の承認を得る（`docs/handoffs/2026-11-30-kindle-kdp.md`）
- 1級土木の穴を拾う位置付け（[[project_revenue_diagnosis_2026_06]]）
- `in_review`・`live` の本は、明示の改訂作業でなければ前付けを変えない

## 決まり
- 著者名は doboku-note。
- AI 申告は画像＝AI 生成を選ぶとツール名が必須（「ChatGPT」）。
- accessibility の設定は unknown が正直（readable は全画像に alt があるという意味）。
- D-02 など数式の無い本以外は、KaTeX の MathML を `sanitizeMathml()` に通す（U+2061・mo の中のタグ・mtable の width で epubcheck が落ちる）。

## 罠
- KDP は本の作成数に上限がある。超えると `/new/details` の「保存して続行」が進まないだけでエラーが分からない。止めて枠の回復を待つ。
- 出版だけは `--publish-only --commit-publish`。フル再実行は既存ドラフトのカテゴリー操作でハングしうる。
- 修正は既存の本の差し替えで行う。新規作成でやり直すと別 ASIN で重複する（e-01 で発生）。新しい束を出す前に本棚と突合し、提出後すぐ ASIN を記録する。[[reference_kdp_price_change_gotchas]]
- `--sync-status` で写らない本がありうる（本棚の 1 ページ目だけだった実績）。全件はタイトル検索で確かめる。
- epubcheck は構文しか見ない。表示の破損は kindle-book-qa と `npm run check-kindle-format` で拾う。実例: 年度間の同名画像の上書き・選択肢番号が全部「1.」・`<RelatedKeywords>` の露出・出典の資格違い・note の CTA やリンクの残り。
- 系統バグは 1 体の QA が見逃す。複数冊の QA を突き合わせる。
- 建設部門二次の note 原稿は `article.md` と `article-II1/II2/III.md` が混在する。`article.md` だけ走査すると取り逃す。
- `ExamPoint` の問題数は body 全体の部分一致で数えると過大。lead（設問見出し文）で判定する。
