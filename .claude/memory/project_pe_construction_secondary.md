---
name: project_pe_construction_secondary
description: "技術士第二次・建設部門。著者の合格科目（道路・河川・都市計画）の訴求を他科目に混ぜない、語彙は「建設部門」、過去問は問題文のみ、note の公開・PDF 添付の事故"
metadata:
  type: project
---

## 守る
- 運営者が建設部門で合格した科目は**道路・河川・都市計画**。この 3 科目は「合格者が書いた」、他の科目は「元公務員として発注・監督した実務経験から書いた」と正直に書く。全体のブランドは「元・地方自治体の土木職（発注者）の模範解答」。
- 著者の経験・合格科目を創作しない。合格科目外は外部一次情報の factcheck が要る（ハルシネーションが実際に出た）。できなければ未確認と残す。
- 語彙は技術士法の公式部門名の「建設部門」。事実・統計の「建設業」、法定用語、「建設現場」はそのまま。civil-construction-1 は対象外。
- 価格・ラダー・台帳は複製しない。`config/products.json` と `content/note/技術士建設部門/noteコンテンツ計画.md`。価格の段は [[project_note_revenue_strategy_2026]]。

## 構成
- 過去問は `pe-construction/`（`pe-construction-{rNN}-{subject}`・必須Ⅰ＋選択11科目・問題文のみ）。
- note は BK-I＋BK-01〜11。無料の入口記事（サイトとnote）でトップの流入を作る（総監が売れて建設部門が売れなかった原因は検索の入口コンテンツが無かったこと）。
- note 導線: もくじが L2。B 系統の無料記事「〜の論点キーワード」は A 系統と重複するので意図的に hold。無料記事は冒頭のハード CTA を付けず、後半から科目マガジンへ。
- 必須Ⅰの A/B 案は設問(2) の課題選択で分岐し、各案が単独で読め、個別に字数を判定する。

## 罠
- スキャン画像の過去問転記は 300dpi・Opus 必須（sonnet の視覚転記は不可）。
- 区分別 `article-*.md` と予想のテーマ別記事が混在する。`article.md` だけの走査は選択科目を落とす。
- 公開は成功しても URL の取得だけ失敗することがある。再作成前に実在照合して ID を回収する。
- カバーは記事の eyecatch と別物。`default_magazine_header` なら既定画像のまま。
- 「印刷用PDF付き」の本文とライブ添付は別。添付後に有料境界とカードを確かめる（本文更新で添付が消えることがある）。添付の日次上限は [[reference_note_attach_daily_limit]]。

- 第一次の建設部門（`pe-first-stage/rXX-construction`）は別物。URL は [[feedback_sns_docs_url_flat_slug]]。

## 旧い未確認事項
- 次は 2026-06 時点の記録で、現在も未完とは限らない。原稿・台帳・ライブと突合し、残る実作業だけ backlog へ: BK-07 の PDF／BK-01 の noteUrl・予想の公開と添付／BK-09・10 の予想 PDF／BK-I の R03・04・06・07 の本体差し替え／`pe-construction-required` と `-magazine` の重複／道路予想の factcheck。
