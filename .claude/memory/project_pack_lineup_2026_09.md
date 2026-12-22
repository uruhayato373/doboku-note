---
name: project_pack_lineup_2026_09
description: "売れ筋の軸（試験の区切り・全部パック・直前パック）のパック展開。ペルソナ軸の否定は2026-09-19に撤回。暗記ノートの型と過去問復元の禁止"
metadata:
  type: project
---

## 判断
- 2026-09-16 の裏取り: 全部パックは件数が少なく売上が大きい。試験の区切りに沿った単線マガジンが件数の約半分。
- 当時の「ペルソナ（読者職種）軸に投資しない」は **2026-09-19 に撤回**（マガジン購入だけの集計だった）。立場・職種の切り口は残す（`docs/strategy/01_プロダクト戦略.md`「実務立場でも選べるようにする」・[[feedback_magazine_atomic_recollection]]）。
- 競合の直前パックを見て、単品の模試・暗記・出題分析を束ねる直前パックを全資格に置いた。判定は EXP-011。

## 暗記ノートの型
- `Q. …／A. …` を 1 行 1 対、分野を H2、2 番目の H2 が `paidBoundary`（最初の分野が無料）。
- 素材は自前の予想問題・論点集・テキスト章だけ。**RCCM・コンクリート主任技士は過去問の復元を使わない。**
- writer → note-fact-checker → 是正 → publish。問数の 4 箇所同期は [[reference_note_publish_price_field]]。

## 口頭試験ライン
- 総監の完全版は運営者の hearing-sheet の回答待ち（記録時点）。建設部門の口頭は draft と無料記事を発表日に公開する段取りだった。現状は台帳で確認する。

状態・価格・収録は `config/products.json`、実験は `data/business/experiments.json`。
