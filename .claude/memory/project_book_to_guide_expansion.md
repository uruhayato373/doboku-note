---
name: project_book_to_guide_expansion
description: "市販書籍 OCR を公開記事へ展開する手順と罠（原文を Writer に見せない・brief の見出し順の再現・事実照合）。書籍 OCR の台帳と再スキャンが要るページ"
metadata:
  type: project
---

市販書籍は逐語 1 文・図・章立ての流用も不可（`reference-sources-policy.md`）。展開先の表と標準手順は `content-taxonomy.md` §7、workflow は book-coverage-expand（`book-coverage-expansion.md`・`book-coverage-judging.md`）。全 27 冊の展開は 2026-10-11 に完了（pe-cem-essay-guide は見送り）。

## 型
- 親が原文を読み、**30 字以内の語句だけの brief** を親の言葉で作る → Writer には原文を渡さない → H2 は受験者の時間軸で組み、ラベル名・項目数を原本と揃えない → QA＋fact-check → `check-reference-sources:deep`（40 字逐語 0 件）→ 1 記事 1 commit。
- Writer に「brief の見出しは仮。言葉も順も組み直す」と書く（そのまま使うと本の章構成が再現される）。
- Writer に commit させない。文体（ですます／である）を明記する。
- 総監へは書き方本を展開しない（有料 note と衝突・Red Line #3）。「三分割展開法」は JES の登録商標なので使わない。原本の古い制度数値は使わず一次資料へ。

## 再発した罠
- 過去問解説にも転記ミスがある。過去問と食い違ったら両方直す。
- 法規は 2024〜2025 年の改正が多く、書籍も過去問も古い。e-Gov API（`laws.e-gov.go.jp/api/1/lawdata/<法令番号>`）で親が直接照合する。
- 親の brief の規格値も間違う（混和材の計量許容差は ±2%）。JIS の規格名をそのまま参考資料に書くと逐語一致になる。
- 商品・記事の前に、試験形式は市販書・自社原稿でなく実施機関の当年度要領で確かめる。
- QA の WebSearch 予算はセッション共有で枯れる。一次資料の URL は親が先に確認して渡す。
- QA の指示（元の表記へ）と textlint の prh が衝突したら prh を正とする。
- `wc -m` はこの環境で bytes を返した。字数は Python の len で。
- 親が worktree に cd していると子が相対パスを worktree 側へ書く。`git -C` と絶対パスを使う。
- 文字起こしの第1読はサブエージェントが著作権を理由に辞退することがある（運営者の指示の下で親が直接転記した）。
- 新規記事の案は本ごとに重複する。展開前に同じ主題を 1 本にまとめる。
- 週の利用上限で書きかけになったら WIP ブランチへ退避し、develop に QA 前の原稿を入れない。
- 記事の `sources` に書籍 id を足すと既存の長い逐語一致が検査に出る。公式の設問文・法令名の一致は写しではない。
- 図と同じ被写体の写真は入れない。
- 残作業を挙げる前に、同じ資格の他の本の判定で展開価値を確かめる。

## 書籍 OCR
- Drive vault `原資料PDF/書籍/<id>/ocr/`、完了は book-manifest の `ocrStatus=complete`、手順 `scripts/pdf-to-mdx/book-ocr/README.md`。
- 再スキャンが要る: pe-cem-essay-guide（指の隠れ・推測埋め）、civil1-primary-workbook-2021（上端欠け約60p・判読不能は埋めない）、concrete-chief-textbook-2024 p0059。総監標準テキストの一部は内挿。

## 別軸のシリーズへの割り当て（コンクリート実務）
- `config/content-series.json`・`content-series-basis.json`。見出しの語だけで割り当てると文脈を取り違える（節を追ってから語で上書き）。試験で対象外の項目も使える。図は台帳の `visuals` → `check-content-series -- --visual-jobs` を Codex へ。

関連: [[project_civil1_textbook_to_guide_expansion]]
