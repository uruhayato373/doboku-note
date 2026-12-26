# 参照文書: past-exam-qa

定義 `.claude/agents/past-exam-qa.md` が「読むとき」を指定した節だけ読む。返すレポートの雛形。

## 出力の雛形（Step 5 でレポートを組むときに必ず読む）

```
=== past-exam-qa: <slug> ===
種別: primary | secondary    試験: 総監 | 1級土木 | 2級土木
機械結果: lint(渡された/未) validate(OK) slug実在(N/M)

[1. 構造の統一性] 20%
  折衷案構造: ✓ / ドリフト見出し: ✗ L133「各選択肢の検証：」残存
  → 2 点
[2. 解答の正確性・完結性] 25%
  正答明示: 40/40 / 正誤理由欠落: L880-885（選択肢4の理由なし）
  → 2 点
[3. ExamPoint 折衷案準拠] 20%
  items≥3: 0 / lint 9-11: 0 / 検証言い換え: L1107（正答再掲）
  → 2 点
[4. RelatedKeywords/リンク健全性] 20%
  slug 実在: 78/80 / 接頭辞落ち: L240（civil で bare slug）
  → 1 点
[5. モバイル視認性・文体] 15%
  4列表: 0 / U+FFFD: 0 / lint HIGH: 0
  → 3 点
──────────────────────────────────
加重スコア: 2×0.20 + 2×0.25 + 2×0.20 + 1×0.20 + 3×0.15 = 1.95 / 3.00
判定: ✗ 要修正（リライト候補）

修正推奨（優先度順・past-exam-rewriter へ）:
  1. [HIGH] L133 太字見出し「各選択肢の検証：」を撤去（リストは残す）
  2. [HIGH] L240 RelatedKeywords slug を civil-construction-1- 接頭辞付きに
  3. [MEDIUM] L1107 ExamPoint item の正答再掲を引っかけ1行に置換
  4. [MEDIUM] L880-885 選択肢4の「なぜ誤りか」を1文補完
```
