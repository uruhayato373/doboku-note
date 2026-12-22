---
name: project_svg_figure_governance
description: "図版 SVG の正本と検査の地図、固定キャンバス 4:5、キャラ素材、矢印マーカーは右向き・後付け一括改変は全 PNG を再目視、などの罠"
metadata:
  type: project
---

## 正本
- 数値ルール: `scripts/assets/design-tokens/svg-tokens.json`＋`create-svg` SKILL（色は hex 直書き。`<img>` 配信で CSS 変数が使えない）
- キャンバス: `.claude/knowledge/reference/figure-canvas-policy.md`＋`config/figure-canvas.json`。サイトとIG共用の `figure-*.svg` は 4:5（400×500）。YouTube 16:9 は別ファイル `--wide`。正方は不採用
- 監査: `check-mdx` の svg rules（`audit.mjs`）、意味は `svg-figure-auditor`、目視 `npm run svg-gallery`、結線 `check-orphan-figures`
- UI のデザイン: `.claude/knowledge/design-system/design-system.md`（editorial token はページ、`--color-*` は SVG）。IG カルーセル・note カバーは別系統で統合しない

## 守る
- 図に概念名のタイトルを入れない（SNS 書出しと二重になる）。説明サブタイトルは font≤11 で先頭なら可。SVG 内に「出典/総監テキスト/§/図表番号」を書かない。
- 量産した SVG は必ず `svg-figure-auditor` を通す（機械監査は濃色背景＋白文字・色・概念の矛盾を見逃す）。
- 専用の rewriter・canvas-fitter は退役。校正は親が `/create-svg` の手順で行う。
- IG 図（docs/sns）の QA に `audit.mjs` を使わない（サイト図専用で、帯が偽陽性になる）。

## 罠
- 矢印マーカーは右向き三角形（`0,0 W,H/2 0,H`・`orient="auto"`）で定義する。上下向きに描くと 90 度ずれ、audit は検出しない。短い線は `markerUnits="userSpaceOnUse"`。
- 既存スライドを後からスクリプトで一括改変したら、全 PNG を再生成して 1 枚ずつ再目視する（帯が見出しに重なったまま出荷した）。帯を足すときは文字上端＝baseline−fontSize×0.75。配布コピーも上書きする。
- 大型タイトルの不自然な改行は段階フォント auto-fit（`scripts/lib/sns-common/fit-title.mjs`・`lint-stories-titles`）。文字数を削って意味を薄めない。
- `.dark` を付けた直後に同じ evaluate で getComputedStyle すると誤値。

## キャラクター
- 「doboku-note 先生」（白ヘルメット・濃紺作業服・反射ベスト・メガネ）。ポーズ名は `config/character-poses.json` だけを参照（旧 slug は死語。腕組みは無い）。素材の規定は `character-asset-policy.md`、抽出 `npm run character-extract`。

## 残り（記録時点・未確認）
- 共有化: 矢印 marker が共通化されていない（`PdcaCycle.tsx` は直書き）。
- 意図的に残した旧色: 5 管理色・PDCA 4 色・mark 黄・Sun アイコン黄。
- 総監標準テキストの図の記事への埋込と SNS 書出しは運営者の指示で保留（2026-06）。

関連: [[feedback_gate_zero_coverage_false_pass]] [[project_ogp_design_ssot]] [[project_sns_v7_pivot]] [[reference_shared_worktree_autostash_hazard]]
