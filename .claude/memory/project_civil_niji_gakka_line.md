---
name: project_civil_niji_gakka_line
description: "1級・2級土木の二次学科記述の note ライン（学科記述・暗記ノート・まるごとパック）の構成と有料境界、エディタの罠"
metadata:
  type: project
---

1級・2級の学科記述（問題2〜11）の買い切りライン（2026-07-04 公開）。まるごとパックは 1級だけ（設計）。価格・収録・状態は `config/products.json`（`civil-{1,2}-gakka-kijutsu`・`-anki-note`・`civil-1-niji-marugoto-pack`）。バンドルの仕組みは [[reference_note_publish_price_field]]。

## 有料境界（frontmatter `paidBoundary`）
- 学科記述: `出る順①` の直前（1級の施工計画・環境だけ `施工計画・出る順①`）。無料は導入・出題マトリクス・出る順。
- 暗記ノート: 「コンクリート工」の直前（無料は使い方と第1分野）。見本 PNG は `generate-anki-pdf --sample`（有料の答えを出さない）。

## 冒頭カードの配線
- 監査 `audit-note-funnel` は `magazines/` 配下（有料単品）を見ないので、ラインの記事は本文のマガジンリンクがゼロになりうる。
- 2級の無料記事の冒頭カードは 2級の商品を指す（`note-funnel.json` の `topCtaOverrides`）。
- note の OGP カードは自動で削除できない（[[reference_note_update_body_gotchas]]）。誤ったカードは上に正しいカードを足すか、作り直す（運営者が承認した対処）。

## 罠
- `Control+End` は Windows 専用。Mac で PDF が本文冒頭の無料ゾーンに入った。
- 有料境界の「ラインをこの場所に変更」は再描画で detach する → DOM の `el.click()`。
- 目次は最初の h2 の直前に置く。
- 公開記事の削除は `note.com/notes` のカードから。

## 残り（記録時点・未確認）
- まるごとパックの LP を全体公開にして下書きのカードを反映する（状態が曖昧で自動 toggle は危険。手動の UI 推奨）。
- 2級の無料記事に残る旧 1級カードの手動削除（任意）。

関連: [[feedback_workflow_orchestration_gotchas]] [[project_note_write_automation]]
