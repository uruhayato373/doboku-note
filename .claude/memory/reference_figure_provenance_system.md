---
name: reference_figure_provenance_system
description: "図・画像・OGP資産の運用。図の出所/品質台帳(audit-figures)の正本・書籍の図を探す近道・孤児OGP検知(check-orphan-ogp)・cover/ogp全再生成の巻き込み・OGPスクリム・マスコット素材SSOT"
metadata:
  type: reference
---
## 図の出所・品質
正本は `.claude/knowledge/reference/figure-provenance.md`（層・needs・manual_needs・`/figure-quality-loop`）。図を直したら `npm run audit-figures`。
- 出典（PDF・ページ・dpi）の正本は `config/figure-sources.json` の `provenance` だけ。写真は AI 生成のみ・4:3（運営者決定・`image-policy.md`）。
- **過去問のデータグラフは SVG 化しない**（図の幾何が答え。ボケ元の描き直しは誤答を誘発）。
- 答え漏らしは [[project_civil1_primary_answer_key_errors]]。

## 書籍の図を探す近道
`原資料PDF/書籍/<book>/ocr/*.md` にページ印 `<!-- p0122 印字:114 -->` と図の説明がある。図番号で grep すれば PDF のページが分かる。二次問題解説集2021 は 180° 逆さのページがある。
- 書籍から作った記事は、図が 1 節ずつずれる・alt が別の図・図の分割・別教材の図番号の写り込みが起きた（DN-0557）。
- クロップ検査は png と webp の両方に掛ける（DN-0556）。

## 孤児 OGP は check-orphan-ogp で判定する
2026-07、`reference-materials/{slug}/ogp.png` を手動で「MDX 無し」と判断して削除したが誤り。記事は兄弟 dir `reference-materials-{slug}/`（下書き）にあった。OGP の出力先と記事の格納先は違うことがあるので、手の grep でなく `npm run check-orphan-ogp`（`--fix` で削除）を使う。[[project_gsc_pivot_2026_04]]

## カバー・OGP の全再生成は他人の成果物を巻き込む
- `generate-note-covers.mjs` は**引数無しで走らせない**（全件再生成）。`node scripts/build/generate-note-covers.mjs "<記事dir名の一部>"`、出力は `img/cover.png`。
- `npm run ogp` も slug 指定（`--all` は約 2,000 枚）。
- 全再生成してしまったら自分の path だけ `git add` し、対象外は `git restore <path>`。[[feedback_session_start_git_sync]]

## OGP に写真を載せる
通常テンプレは背景に 70% オフホワイトのスクリムを被せるので、写真は薄いゴーストになる。写真を見せるのは別テンプレ `photo-scrim`。[[reference_aidesigner_mcp]]

## マスコット「doboku-note 先生」
運用の正本は `.claude/knowledge/reference/character-asset-policy.md`（人格・外見は `content/sns/_assets/character/CHARACTER-SPEC.md`、ポーズは `config/character-poses.json`）。AI は「透過」「同一人物のグリッド」を守れないので、1ポーズ=1画像・無地背景で生成し `npm run character-extract` で透過する（AI に無理をさせず後処理で担保・[[feedback_no_confirmation]]）。エージェントは作らない（ポーズ選びは台帳引き・抽出は決定的処理）。[[feedback_workflow_orchestration_gotchas]]・[[project_sns_v7_pivot]]
