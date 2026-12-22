---
name: project_mlit_theme_articles
description: "国土交通白書×テーマ別トレードオフの8記事（総監）。思考プロセスの代筆はしない・R8予想はWebに具体化しない・noteと解説を重複させない"
metadata:
  type: project
---

合格体験ポジション（[[project_v3_strategy]]）の中核。白書ハブ `mlit-whitepaper-2025`＋テーマ記事 `essay-mlit-*` 7 本（`pe-comprehensive-management` の guide・8 本とも公開済み）。上位ハブは `management-tradeoffs` の「テーマ別深掘り」。

## 守る制約
- **AI による思考プロセスの代筆は禁止**。本文を充実させるときは運営者自身の思考を反映する（合格体験が資産の本質）。競合は「正解」を売り、こちらは白書→対話→トレードオフ構造化→過去問適用の過程を見せる。
- R8 予想は Web では「再出題の可能性」まで。具体の予想は note の有料に置く。
- note と技術解説を重複させない（Red Line #5: Web はフレーム、note は完成答案）。
- 本文が薄いリンク先へ Callout を一括注入しない（SEO の評価が下がる）。

## 仕組み
- テーマ→過去問の Callout は AI 推定を含み「(要確認: AI推定)」は運営者の見直し待ち。当時の対応表と注入スクリプトは今のツリーに無い。
- note CTA の配置は `src/lib/magazine-placement.ts`。
- ピラー過去問の計算を守るため `build-pillar-exam-questions.mjs` の `EXCLUDE_SLUGS` に登録済み。

## 残り（2026-05 時点・未確認）
- 「論文4ステップ適用例」「過去問適用パスポート」「5管理の対立構造」の本文は運営者が順次書く想定だった。

関連: [[feedback_no_pe_construction_application]] [[project_gsc_pivot_2026_04]] [[project_essay_pattern_analysis]] [[project_note_a1_rewrite]] [[feedback_essay_char_limit]]
