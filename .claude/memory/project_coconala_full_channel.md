---
name: project_coconala_full_channel
description: "ココナラの方針（入口=診断と月額の添削の2段、note×1.1 の価格ルール、外部誘導禁止、捏造しない、長期不在は全件休止）とフォーム操作の罠。価格と状態の正本は config/products.json"
metadata:
  type: project
---

## 正本
- 方針: `docs/strategy/03_収益化戦略.md`「ココナラ: 入口と月額の 2 段」、競合は `06_販売チャネル競合分析.md`
- 価格・状態: `config/products.json`（`src/lib/coconala-services.ts` は生成物）。本文は `config/coconala-listings.json`
- 運用: `.claude/knowledge/reference/coconala-operations.md`、`/coconala-publish`・`/coconala-order`・`/coconala-status`
- 状態は `npm run coconala-orders`・`check-coconala-live`

## 決定と制約
- 会員制は撤退（2026-09-30）・月額の会員制は今後やらない（2026-11-17）。note=買い切りの本店、ココナラ=人が手を入れる商品の売り場。
- 2026-11-30 から: 入口＝診断、継続＝定期購入の月額の添削（定員あり）。教材は note の買い切りで売り、月額は人の作業だけ。
- **価格ルール（運営者決定）**: PDF は note で同じ中身を最安で買う価格 ×1.1 を刻みに切り上げる（note より安く売らない）。`check-coconala-wiring`。
- 技術士向けは 2026-07 に市場実測で見送ったが、現在は診断・月額を出品している。
- **Red Line #2 は「捏造をしない」**（本人の実工事をヒアリングで文章化するのは可。宣誓・欠落は〇〇・本人確認・合格保証しない）。2級の答案作成版は運営に「学校の課題の代行」とみなされ取り下げられた → 指導として出す。
- 外部誘導禁止: ココナラの文面に note・サイトの URL を書かない。導線はサイト /links → ココナラの一方向。C 系 PDF は note の URL・CTA を除き、`pdftotext` で 0 件を確かめる。
- 自動化してよいのは出品・修正・価格・休止・受注と DM の収集まで。**トークルームの返信送信は運営者**。
- KDP: 一次過去問 PDF は Select 独占の対象に注意（経験記述はロックなし）。
- 長期不在: 48 時間無連絡で自動キャンセル。不在中は全件受付休止。`paused` は `pauseReason`（`retired`／`absence`）を分ける。復帰は `coconala-pause -- --resume --absence --commit`（`--all-listed` は使わない）。

## 運用の知見
- はしご（診断→添削→パック）は外から買い分けできる形にする（単品の違いが分からず DM が来た）。価格の天井は実測 ¥10,000、超えるには労働を足す。
- 見積りは DM の相手宛（添付 5 個まで）。同じ取引に販売日が 2 つ出るので突合は入金日。
- 納品予定日を登録すると「未返信」が false になるが 48h 期限は残る。出品一覧は 10 件ずつ。受注一覧だけだと購入前 DM を落とす（DM は開かず収集）。
- 同じ日に新規出品 5 件以上は通らなかった（原因未確認・翌日 1 件ずつ）。

## フォームの罠
- タイトル 25 字未満＋末尾「ます」は固定で自動付与。キャッチ 15〜30 字必須。カテゴリ 3 段＋ジャンル必須。
- 価格は固定候補の combobox（任意額不可）。旧実装は選択失敗を warning にして旧価格のまま再公開し偽成功した。警告があれば中止し、保存後に公開ページの価格を照合する。
- 表示の手数料込み額（×1.1）を出品価格と読まない。
- 編集ページは `/mypage/services/{id}`（`/edit` は 404）。孤児下書きは `coconala-delete-draft`（dry-run 既定）。

関連: [[reference_competitors_civil]] [[feedback_no_confirmation]] [[reference_note_publish_price_field]] [[reference_note_status_reconciler]]
