---
name: project_ogp_design_ssot
description: "サイト OGP と note カバーのデザインの正本と罠（両 SSOT の同時更新、資格色は note-cover-tokens.json を先に見る、OGP の R2 欠落でリンクカードが出ない）"
metadata:
  type: project
---

OGP は「継続的に相談・改善」する方針（2026-06-16 運営者指示）。

## 正本
- デザイン: `.claude/knowledge/reference/ogp-prompts.md`（過去問の per-page 規約もここ。資格の構造で主題が違うので揃えないのが正しい）。運用は `ogp-create` SKILL。**変えたら両方を同じ commit で更新**。
- 色: `scripts/assets/design-tokens/note-cover-tokens.json` を OGP と note カバーで共用。新資格の色はここを先に見る（コードにハードコードして色が衝突した）。新カテゴリは `CATEGORY_TO_EXAM_KEY`・tokens・ogp-prompts の 3 点。
- 供給は CI（`ogp-supply.yml`）。[[project_asset_audience_routing]]

## 要点と罠
- サイト OGP（mono-tag）は全幅。**note カバー（G2）は中央 630×630（590px）厳守**（フィードの 1:1 クロップ）。混同しない。
- `og:title` は素の title、`<title>` は seoTitle（カードに接尾辞を出さない）。
- satori は `linear-gradient(135deg)` の原点コーナーを塗る（左上の四角の原因）。radial-gradient を使う。grid は描画されない。
- 目視は `npm run ogp-gallery`・`note-cover-gallery`。`check-note-cover-fit` は 1280 幅を超える溢れだけを検出。
- note カバーは試験区分＝色、系列＝濃淡。キャラ立ち絵は無料・入口系だけで、有料・過去問は文字だけ（権威性）。
- `generate-note-covers.mjs <slug>` は部分一致で他級を巻き込む。

## リンクカードが出ないとき
- 多くは og:image の R2 404（HTML は 200）。`npm run check-ogp-coverage`。手動復旧は `npm run ogp`→ogp.png だけ commit→`gh workflow run r2-sync.yml -f dry_run=false -f images_only=true`→`curl --ssl-no-revoke -A facebookexternalhit/1.1` で 200。会社 PC は R2 S3 API が遮断されて 407/000 が出る。

関連: [[project_note_write_automation]]。デザインの反復中は毎回 deploy しない（[[feedback_deploy_discipline]]）
