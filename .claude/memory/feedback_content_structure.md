---
name: feedback_content_structure
description: "記事の構成・書式規約: 図は本文に統合し caption に図の説明を書かない・歴史は省く・概要キーバリュー表禁止・太字は30字以下・ガイドは3000字以上・MDX に価格/内部 ID を直書きしない"
metadata:
  type: feedback
---

## 図表・数式・歴史の構成（原則8〜10）
取捨の基準は「得点に直結するか」。図表は独立した「図解」節にせず本文に統合し、データ表は計算過程とセット。分数は ÷ 表記にして SVG 化を優先（`\frac` はモバイルで読みにくい）。歴史・背景は試験で問われなければ省く。

## `<ArticleImage>` の caption に図の説明を書かない
図の説明は本文で（caption は本文と重複する。ユーザーが繰り返し指摘）。出典などの短い帰属情報は content-principles.md が caption に許可している。スキルのテンプレや古い記事に説明 caption が残っていても真似しない。

## キーバリュー概要表を作らない
「法律の概要」「基本情報」の表は冒頭の散文と重複する。基本属性は散文に。表は比較対象がある場合だけ。

## 太字は30字以下の核心語だけ
定義文「○○とは…である」を長文ごと太字にしない。太字は方法論の中核・固有の用語・キー数値や略語。長ければ定義と要素列挙を2文に分ける。書いた直後に字数を数える（3ページ連続で59字以上を書いた）。

## ガイド記事（group: guide）は本文3,000字以上（2026-06-21 ユーザー方針）
未満は thin content（散文が箇条書き・表・Callout に逃げた兆候）。水増しでなく具体（数値・体験・選択基準）で足す。過去問・キーワード・textbook には適用しない。`check-guide-length`、正本 content-principles.md §25。[[feedback_factcheck_guide_facts]]

## MDX 本文に note マガジン価格と内部 ID（`M3` 等）を直書きしない
価格は `src/lib/note-magazines.ts` から `<MagazineInlineCard>`/`<MagazineSidebarCard>` 経由だけ（改定時に本文を書き換える運用は無理）。本文はタイトルと公開予定日まで。見つけたら削除。`content/note/**` の原稿の扱いは [[feedback_note_cta_no_price_linkcard]]。白書 URL も同様に `src/lib/whitepapers.ts` が SoT（`<SourceBadges>`）。
