---
name: reference_quality_audit_system
description: "品質・検査基盤の罠。quality:audit／lint-mdx-mobile のルール追加・KaTeX 監査・採点 census の profile 追加と weighted 再計算・追跡下と on-disk の件数差・URL移行の置き去り参照（check-e2e-targets・PSI）"
metadata:
  type: reference
---

## 統合ランナー
`npm run quality:audit`（report）／`:ci`（gate）／`:weekly`（ops）。定義は `scripts/ops/quality-audit.mjs` の宣言的 CHECKS（`ci`・`ops`・`cadence`）。壁時計や外部通信に依存する検査は `ops: true, ci: false`。
新規チェックの三点セット: 閾値=`config/`（content-rules.json 等）、純ロジック=`#lib/*`（ユニットテスト付き）、CHECKS 登録。

## lint-mdx-mobile.mjs にルールを足すときの罠
1. rule-ID は `grep "rule: '"` で既存を確認（7-1/7-2 は太字ルール）。fullScan に足すと未追跡の既存ルールが露出して大量 regression になる。
2. `/* */` コメント内の `{/* */}` や `figure-*/ogp` の `*/` がコメントを閉じて SyntaxError になる。
3. `content-rules.json` は `defaults`（重大度）と `fullScan.rules`（ラチェット）の両方に登録。後者が無いと死にルール。
4. 追加後 `npm run update-content-quality-baseline` と `quality-snapshot` を同一 commit。
5. 純関数は `(lines, findings)` で content 相対行を push（offset は本体がシフト。0-1/0-2 のみ除外）。

- 装飾絵文字（7-3）は curated denylist。`\p{Extended_Pictographic}` は ⭕★↔ 等の正誤・関係記号を誤検知する。
- 過去問の多列データ表（ふるい分け・配合計算・規格表）は `content-rules.json` の `overrides[category][group]` で 1-3/1-4（exam は 15-2/15-3 も）を無効化する。箇条書き化しない。keyword/guide の表・散文は免除せず直す。
- KaTeX: `npm run audit-katex`（規則は content-authoring.md）。罠: `preprocessMDX` は `$$` 行と行内 `$...$` しか保護しないので、区切りに単独 `$` を使うと `{}` がエスケープされ数式が壊れる（`detectSingleDollarBlocks` で検出）。JSX prop 内の `$...$` は audit 対象外。

## 採点 census
`npm run quality-census`（`scripts/build/build-quality-census.mjs`）が published 記事 × `.claude/state/*quality-scores.json` を突合し `.claude/state/quality/census.json` を作る。内部ルーブリックは本文分量軸を持たず Google の index 判定とは直交するので、本文 3,000 字未満（keyword/guide/textbook）を thin として別に出す。

新 profile の作法:
- `{profile}-scores.json` は `{version, categories:["<category>"], scored_at, pages:{<bare-slug>:{slug,group,scores,weighted,weak_axes,qualitative_comment,scored_at}}}`。**top-level `categories` 必須**（bare slug の解決）。pages のキーは category を除いた slug。
- 採点は `guide-qa`／`past-exam-qa`／`article-proofreader`／`keyword-qa` を直接並列起動してよい。**weighted はエージェントの返り値を信用せず scores から再計算**（0 軸は 1.0 クランプ・textbook は mobile 0.3）。census は保存済み weighted をそのまま読む。
- ルーブリック不適合（ハブ・pillar 等）は、本文を崩さず正しい Evaluator で再採点する（ユーザー決定）。過去問の解説ページは再採点しても落ちれば真のギャップ。内容の誤りは原典照合が要り、LLM の推測で直さない。総監 keyword は再採点しない。
- 参考資料の URL は追加前に curl で実測（使用実績のある URL も rot する）。

## untrack 後は on-disk 件数の検査がローカルだけ緑
`git rm --cached` は実体を残すので、readdir で数える検査は手元で緑・CI だけ赤になる（2026-08-21）。環境差を疑う前に追跡下（`git ls-files`）と手元の件数を比べる。下限を下げる前に、減った分が `.claude/state/assets/manifest.json` に sha256 付きで載ることを確かめる。

別型（2026-08-30）: 「実体**または**退避台帳」で判定する検査は、手元に実体があると台帳側の分岐を一度も実行しない（CI で全件赤）。台帳は自前で JSON を読まず `loadManifest()`（書き戻しは `loadManifestRaw()`）、出力に台帳に載っている件数を出し、実体を退避した状態で検証する。

## URL 移行で置き去りになる旧 URL 参照
2026-08-30 の IA 移行で e2e fixtures・`uptime-ping.yml`・`config/psi-urls.txt` が転送元を叩き続けた（サイトは正常で検査だけ恒久的に赤＝本物の障害を見落とす）。Lighthouse は 301 を追うので lab 値は出るが、**CrUX(field) は要求 URL がキーなので転送元は常に 0**。lab が出ていても計測できているとは読まない。`npm run check-e2e-targets`（要 build・ci.yml/e2e.yml）が止める。新しい URL 一覧は `URL_LIST_FILES` に足す。
PSI field の 0 件は移行より前の 2026-08-18 からで原因は別（psi-config.json は CrUX 側の供給停止と記録）。混同しない。

関連: [[project_asset_audience_routing]] [[project_standards_chapters]] [[project_gsc_pivot_2026_04]] [[feedback_metrics_cicd_supplied]]
