---
name: project_note_write_automation
description: "note の書き込み（公開・本文置換・価格・収録）は Playwright＋システム Chrome。反映は記事単位の同期（土曜の収集）。再発した罠（境界・偽成功・添付・ライブ照合）と正本の場所"
metadata:
  type: project
---

## 正本
- 手順と罠: `.claude/knowledge/reference/note-api-verification.md`。スキル: note-magazine-create / -cover / note-publish / note-magazine-add / note-attach-pdf / note-edit-magazine（いずれもユーザー起動限定・サブエージェント化しない）
- 商品の正本: `config/products.json`（`src/lib/note-magazines.ts` はサイトが読む形）。配置は `src/lib/magazine-placement.ts`
- 安全の型: 既定は dry-run／draft、`--commit` のみ実行 → note 公開 API で実体を確かめる

## 記事の同期
- 2026-09-29 から公開記事への反映は記事単位。部品を分けて流すと同じ記事を何度も「更新する」ことになる、という運営者の指摘で作り替えた。
- note を直したら原稿を develop へ入れるだけでよい（土曜の Mac の収集 `scripts/ops/weekly-collect.mjs` の note-sync 段が反映、note-sync-check 段が照合）。急ぐ記事だけ `note-update-body --sync --article <path> --commit`。
- 状況は管理画面 `/content/note-sync` か `npm run note-sync-plan`、ライブは `npm run check-note-sync`。
- 見た目を変えたら `note-cover-tokens.json` の `designVersion` を上げる。

## 罠
- Playwright 組み込み Chromium は bot 判定される。`channel:'chrome'`＋`--disable-blink-features=AutomationControlled`。
- 本文は ProseMirror。既存段落の上書きは壊れる。全文置換は「全選択→Delete で空にしてから paste→probe 文字列を確認」。選択状態のままの paste は無音で失敗する。
- 公開記事は下書き保存では残らない。「公開に進む→更新する」で即公開される。
- リンクカードは実入力（type＋Enter）でしか作られない。paste では作られない。
- 本文末尾への移動に `Control+End` は使えない（Mac で無効。有料 PDF が無料ゾーンに入った実例）。
- 「ラインをこの場所に変更」は再描画で detach する。`page.evaluate(()=>el.click())`。
- `--keep-boundary` は本文のブロック数が変わる更新で境界を壊す。CTA・段落を足すときは `--boundary-h2`。
- 価格欄の全選択は Mac で `Meta+A`（`Control+A` は桁が化ける）。序章など据え置く記事は sweep で `--exclude`。
- quick-create のマガジンは無料専用で後から有料にできない。有料は `note.com/magazines/new`→「有料(単体)」。タイトル約 30 字・アピール 250 字を超えると保存できない。
- 公開済み記事はエディタから削除できない。`note.com/notes` のカード「…」から消す。
- リッチエディタは既存ブロックの削除・移動に抵抗する。構成を大きく変えるなら作り直しが確実。挿入は安定。
- 目次は最初の h2 直前に置く（本文先頭だと導入を分断する）。
- 「fail=0」のログは信じない。noteId が API（`/api/v3/notes/{id}`）で実在するか確かめる（幻の noteId が書き戻された実例）。[[feedback_note_article_three_set_dod]]
- ライブの CTA 照合は API の `data.body`＋`data.embedded_contents` だけを見る（body だけは全部✗、JSON 全体 grep は偽陽性）。ソースにあってもライブに無いことがある（`audit-note-funnel --live`）。修復は `note-append-cta`（直後ブロックのスタイルを継ぐので段落が続くアンカーを選ぶ）。
- R8 予想の有料記事は、ソースがライブより古い可能性がある（書き戻し未確認）。そのまま再投稿するとカードを失う。
- 予約投稿 `note-publish --schedule` のセレクタは実走未確認（記録時点）。日時を確定できなければ下書きに退避する。
- 同じ note プロファイルへの書き込みは直列。
- サイト CTA: `noteUrl`＋`published:true` で発火。カードは正方形クロップなのでカバーは中央 630×630 に要素を置く。`<SeeAlso items>` の誤用は 500。

関連: [[reference_note_cover_v5_rollout]] [[project_asset_audience_routing]] [[reference_site_magazine_cta_firing]] [[project_pe_construction_secondary]] [[project_revenue_diagnosis_2026_06]] [[feedback_essay_char_limit]]
