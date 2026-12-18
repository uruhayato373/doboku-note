# 添削プロファイル: civil-keiken（1級・2級土木 施工経験記述）

**統合しない（判断の記録）**: 土木の顧客返信文・骨子・診断には専用の機械ゲート（`check-tensaku-reply`・`check-kosshi-sheet`・解答欄の字数）と試験制度の誤り表がすでにあり、既存の 2 体が実運用で通っている。新しい 2 体の civil-keiken は**既存の 2 体を指すだけ**で、規則を写さない。

## 使うエージェント

- 下書き（添削・診断・骨子）: `civil-keiken-tensaku-drafter`（`/keiken-tensaku`）
- 採点: `civil-keiken-tensaku-qa`（機械ゲート `scripts/checks/check-tensaku-reply.mjs`・骨子は `check-kosshi-sheet.mjs`）
- 判定の典型例: [2 級経験記述の添削テンプレ「判定の典型例」](../../../../content/note/1級・2級土木/2級土木/2級経験記述-添削テンプレ.md)（◯＝A・△＝B・×＝C）

## このプロファイルで tensaku-drafter・tensaku-qa が呼ばれたとき

書き始めず・採点せず、上の既存 2 体を使うよう親へ返す。`check-tensaku-draft` はこの資格に使わない（観点の行を持たない）。

## 共通の規則

運営者が過去に直した点（判定を厳しくしすぎない・専門外を断定しない・答案に無い事実で例を埋めない・外への誘導を書かない・採点者を名乗らない）は既存 2 体の本文と `check-tensaku-reply` が持つ。
