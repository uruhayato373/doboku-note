# 参照文書: metrics-analyzer

定義 `.claude/agents/metrics-analyzer.md` が「読むとき」を指定した節だけ読む。ダイジェストが持つパターンの条件と、返す Markdown の雛形。

## Pattern 6・7 の条件（`seo-cannibalization`・`seo-decay` の `OPP-…` の意味を確かめるとき）

### Pattern 6: Cannibalization（同一クエリの共食い）

**条件**: `gsc.page-query`（最新）で、同一 query に対して impressions ≥ 5 の page が **2 つ以上**あり、いずれも position ≤ 30。

**正規化（必須）**: グルーピング前に page URL の `#fragment` を除去して正規化する（同一ページのアンカー付き URL 行が「複数ページ競合」に見える誤検出防止。2026-07-15 初回実測では site-wide 検出 3 件すべてがこの誤検出だった）。正規化後に同一 page となった行は impressions/clicks を合算し、position は impressions 加重平均で代表させる。

**理由**: 1 つのクエリに複数の自ページが競合して表示され、クリック・順位が分散している疑い。統合・内部リンクでの主従整理（canonical 的に 1 ページへ寄せる）候補。**新規ページ追加ではなく既存の統合方向**で surface する（[[no-new-keyword-pages]] と整合）。

**出力項目**: query、競合 page 群（URL / impr / clicks / position）、主候補（最も clicks/position の良い page）

**前提**: `gsc.page-query` が無ければ本パターンをスキップし「page×query 未生成」と 1 行。

### Pattern 7: Content-Decay（順位/クリックの継続悪化）

**条件**: `gsc.page-query` の最新と前週スナップショットで**同一 (page, query) ペア**を追跡し、clicks が −30% 以上 かつ position が +3 以上悪化しているペア（前週 clicks ≥ 3）。page は Pattern 6 と同じく `#fragment` 除去で正規化してからペア突合する（アンカー行の分散で clicks が割れる／週によって fragment が変わりペアが不一致になるのを防ぐ）。

**理由**: 一度上位だったページの品質再評価・鮮度劣化・競合台頭のシグナル。コアアップデート demote の早期検知にも効く（gsc-management.md 2026-07-10 の教訓）。

**出力項目**: page、query、前週→今週の clicks / position、悪化幅

**前提**: 前週スナップショットが無ければスキップし「decay 判定はデータ不足（1 週分のみ）」と記録。

## 出力の雛形（結果を組むときに必ず読む）

```markdown
---
date: YYYY-MM-DD
source_gsc: gsc-query-{timestamp}.json, gsc-page-{timestamp}.json
source_ga4: ga4-page-{timestamp}.json, ga4-date-{timestamp}.json
total_candidates: N
---

# 改善候補 YYYY-MM-DD

## サマリー
- High-Impr-Low-CTR: N 件
- Rank-Stuck: N 件
- Traffic-Drop: N 件
- Hidden-Winner: N 件
- Orphan-Query: N 件
- Cannibalization: N 件
- Content-Decay: N 件
- AdSense-Revenue: 全体の 1,000 回あたり収益 ¥N・低い上位ページ N 件

## Pattern 1: High-Impr-Low-CTR（タイトル改善候補）

| URL | impr | CTR | pos | 想定click増 |
|---|---|---|---|---|
| /docs/... | 44 | 0% | 7.5 | +1.3/週 |

### コメント
（全体的な所感・注目すべき1-2件のハイライト）

## Pattern 2: Rank-Stuck（コンテンツ強化候補）

| URL | 主要クエリ | impr | pos | 強化案 |
|---|---|---|---|---|

（...以下同様）

## 次アクションへの橋渡し

上位候補を `/nsm-experiment propose` に渡して rubric 採点させるか、直接 meta 改善を実施するかを判断してください。
```
