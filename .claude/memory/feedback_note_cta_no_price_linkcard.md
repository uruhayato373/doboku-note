---
name: feedback_note_cta_no_price_linkcard
description: "note原稿の書式規約: マガジンCTAは価格を書かずURL単独行でリンクカード化・段落は短く(reflow)・もくじindexは導入文+カード・HTML非対応。note-lint/prepublishで機械化"
metadata:
  type: feedback
---

対象は note 原稿 `content/note/**/article.md`。

## マガジン導線 CTA の3原則
1. **価格を本文に書かない**。改訂で陳腐化し SoT（`src/lib/note-magazines.ts`）と二重管理になる（入口記事16本が旧価格のままだった）。本文は訴求価値だけ。
2. **リンクカード化**: 導入文（現行仕様・価格なし）→空行→**URL 単独行**→空行→短い締め。マガジン・他の note 記事への CTA はこの形。本文中の参照やサイトへの誘導は markdown リンク可（UTM 維持）。旧版の年度・字数を残さない。
3. **段落は短く**（モバイル）。

機械ゲート: `check-note-magazine-cta.mjs`（note-lint と `/note-prepublish-review` が BLOCK。価格が別段落の旧パターンは判定外）。正本 content-principles.md §14-c。

## 段落は1〜2文・120字以下（§14-e）
- `npm run note-reflow -- [--target N] <file|dir>` が文（。）境界で改行だけ足す（`--dry` で点検。120字超の単文は手で分ける）。
- 適用後は `git diff` で `![` 行が壊れていないか確認（alt 内の「。」で分割した事故あり・修正済み）。
- **公開前に `/note-prepublish-review` を省略しない**（急いで直接 publish し段落長の WARN を見逃した）。

## もくじ index（`noteSeries: 総合案内`）の書式
- 主力5-6誌は〈太字見出し＋2-4文の導入＋URL 単独行〉。ロングテール（総監ペルソナ・建設の科目等）は markdown リンクの列挙を残す。冒頭に「状況別・まず1冊」診断（表は不可、箇条書き）。**価格は index でも禁止**。L1 は資格分岐＋主力1誌＋L2 送客の薄いルーター（各 L2 の noteId は保持）。
- Why: 競合は導入文＋カードが標準で、生リンク羅列は CTR を取りこぼす。
- 「もくじ」の呼称は note-funnel.json の bottomCta と結合しているので H1 の【○○もくじ】接頭辞は残す。
- 書き換え前後で `grep -o 'note.com/dobokunote/m/[a-z0-9]*' | sort -u` を diff（L2 からスラッグを落とさない）。note-reflow→note-lint→audit-note-funnel。
- 関連 [[project_pe_construction_secondary]]

## note は HTML 非対応
`<details>`・`<table>`・`<div>`/`<style>`・タブ等は不可で、markdown の表も不可（箇条書きにする）。**答えを隠す・操作で切替・動画埋め込みが要る企画は note に置かない**（1問1答・クイズは SNS、診断・検索はサイト）。note は長文・ストーリー・テンプレ・合格体験。

関連: [[feedback_gate_zero_coverage_false_pass]] [[feedback_note_catalog_regen]]
