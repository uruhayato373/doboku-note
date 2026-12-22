---
name: project_civil1_textbook_to_guide_expansion
description: "1級・2級土木の非公開テキスト OCR を事実根拠だけに使ってオリジナル散文の guide を書く。チェックリストと、2級にはテキスト本が無いこと"
metadata:
  type: project
---

`docs/textbook/` の市販テキストの OCR は**公開禁止（著作権）**。事実根拠の参照だけにし、逐語コピー・章構成なぞり・書籍図の埋込はしない（[[feedback_no_verbatim_book_reflection]]）。OCR の字句は近似なので、条文・数値・定義は原典 PDF で照合する。

## guide を書くときの型
- 末尾は `## 次のステップ`＋`SeeAlso` 1〜2 件 → `## 過去問で確認しよう` → `## テキスト参照`。見出し「まとめ」や箇条書きの羅列は不可。
- リードは読者の共感・問題提起から（事実ファースト不可）。各 H2 は散文 200 字以上。文末 3 連続を避ける。
- 公開前に `check-guide-length`（3000 字以上）→ guide-qa → **guide-fact-checker は必須**（AI 執筆は事実誤りを多数出した）→ OGP → refresh-indexes。
- `SeeAlso` は本番に実在するページだけ（`check-sns-urls`）。textbook の参照結線は公開・deploy の後。
- 試験のポイントは `Callout type="note"` を ExamPoint の代わりに使ってよい（guide ピラー型・content-principles §5 の例外）。
- 第1次の問題A（土木一般・専門土木・法規）は `primary-*-a`、問題B（施工管理）は `-b`。
- 図や機械諸元は PDF 無しで推測生成しない。

## 2級
- 2級はテキスト本のスキャンが無い（過去問 PDF だけ）。1級の内部テキストは施工管理系の事実照合に使えるが逐語転載しない。専門土木は WebSearch 前提。

## 写真・図
- 機械系の写真差し替えは、生成画像を先行公開しない（生成→差し替え→commit を一体で）。SVG の規約は [[project_svg_figure_governance]]。

## 運用
- 量産は workflow で 2 本ずつ（多段×6 並列は止まる）。args は `JSON.parse` でガード。[[feedback_workflow_orchestration_gotchas]]
- keyword-rewriter の失敗型: セクション順の逆転、ExamPoint に禁止表現。WebFetch が使えない環境では web を禁止し、ページ数を渡しすぎると再委譲して重複書込する。

関連: [[project_book_to_guide_expansion]]
