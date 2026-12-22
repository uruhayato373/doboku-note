---
name: feedback_platform_only_artifacts_destroyed_by_bulk_ops
description: "note等ライブ側の不可逆リスク: SoTに無いライブ固有物(PDF添付)を一括置換が破壊・外向き一括操作は必須/任意を実測で分ける・販売実績のある有料記事は下書き戻し不可・単品価格は3層ドリフト"
metadata:
  type: feedback
---

## SoT に無いプラットフォーム側の成果物は、SoT ベースの一括操作が黙って壊す
2026-07-28、送客リンク是正の全文置換を建設部門 196 本に流し、**PDF 添付カードを 179 本ぶん消した**（添付は article.md に現れない。購入者が対価を受け取れなくなった）。同日、公開して添付し忘れた ¥1,980 商品も判明。
- **Why:** 一括操作は SoT を正として上書きするので、ライブ固有物は差分にも出ず無音で消える。回避の `--images-only` があったのに既定で止まらなかった。
- **How to apply:**
  - ライブへ一括で書く前に「SoT に無いがライブにある物」（添付・予約設定・プラットフォーム側メタ）を数え、壊すか保全するかを明示的に決める。
  - 回避オプションが要る危険な既定は逆にする（既定は中断、破壊は `--allow-*` のみ）。
  - 各工程の出口で落とす（公開＝添付忘れ、添付＝live 実測、全置換＝事前中断、累積＝横断ゲート）。
  - done-log は `.tmp` でなく追跡下の `.claude/state/` に置く。
  - API フィールドを名前から推測しない: note の `remained_file_num` は添付数ではない。著者ログインで `a[href*="api/v2/attachments/download"]` を数える。
  - 有料エリアの添付は未ログインで見えないので CI では原理的に検査できない。ソース層=CI、ライブ層=ローカル（[[feedback_gate_zero_coverage_false_pass]]）。

## 外向きの一括操作は、案の前に「やらないと何が壊れるか」を実測する（2026-09-24）
本数・間隔・順番の案の前に、やらない場合の実害を実測し「必須」と「任意」を分けて出す。
- **Why:** `check-note-republish` の「要再公開 674 本」をそのまま全文置換の案にした。旧 `/docs/` は 301 で実害が無く必須は 1 本だけだった。逆に 1 つの PR の差分だけを根拠に「必須は 1 本」と絞り、同じ drift に混ざった表示崩れ修正（太字が `**` のまま出る）を見落とした。起点の PR 本文の SEO 理由も読み落とした。全文置換は境界・画像・PDF を壊しうるので、不要な分まで流すのは害。
- **How to apply:** surfacer の件数を作業量にしない。読者・計測・SEO のどれが実際に壊れるかを実物で確かめる（curl の 301 と UTM・ライブの 404）。起点の PR/カードの「なぜ」を読み、効果はデータで裏取り（できなければ「未検証」）。drift は記録時の版と現原稿を比べ変更の種類ごとに数える（`check-note-republish` の 301 等価判定・`note-republish-plan`）。任意分は次の改稿時かデータが揃ったら実行を既定にする。

## 販売実績のある有料記事は「下書きに戻す」不可
有料記事・販売実績がある記事・有料/定期購読マガジンに入れたことがある記事は下書きに戻せず、公開停止は不可逆の「削除」だけ。大改稿の差し替えは **/new で公開 → マガジン入替（新を追加し旧を外す）→ 旧は孤児化**。削除は販売履歴ごと消えるのでユーザー確認必須・原則は孤児化。手順は update-mode.md「対象の制約」。

## note 単品価格は 3 層（doc 散文・frontmatter `price:`・ライブ）。値上げは全層に当てる
- 2026-07-24、doc に残った古い「¥500」を欠落記事の既定値にして 18 本が値崩れ。2026-07-28、`note-magazines.ts` だけ更新して 116 本がライブと不一致。
- **Why:** 陳腐化した doc が次の作業の入力になる。frontmatter↔live の突合は両方が同じ誤価格だと検出できない。
- **How to apply:** 価格の是正は doc の数値を信じず、同一マガジンの現行価格を note API で実測して揃える。値上げは frontmatter（`note-price-sweep`）と live（`note-article-price-sweep`・境界ガードは [[reference_note_update_body_gotchas]]）の両方を回し doc も同 commit。ソース内の一貫性は `check-note-price-consistency`（意図的な差は `config/note-price-consistency.json` に理由つきで免除。live は見ない）。価格は doc の散文にも数値で書かない（SSOT へリンク。[[feedback_content_structure]]）。

関連: [[feedback_metrics_cicd_supplied]] [[feedback_note_article_three_set_dod]]
