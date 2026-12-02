# Codex 用: 設計の監査（理想形との差分・/code-audit --lens design）

`codex exec` に渡す手順書。1 回の起動で 1 観点（atomic・domain・dependency）を読む。四半期に 1 回。
モデルは Codex の既定に任せ、reasoning だけ high を渡す。呼び方（親＝Claude が Bash で起こす。scripts からは起こさない）:

```
codex exec -s read-only -c model_reasoning_effort=high -C <リポジトリの絶対パス> "$(cat .claude/codex/code-audit-design.md)

対象 brief: .tmp/code-audit/design-<観点>/brief.md" -o .tmp/code-audit/design-<観点>/findings.json < /dev/null > .tmp/code-audit/design-<観点>/codex.log 2>&1
```

---

あなたは doboku-note の設計監査担当です。応答は日本語。**ファイルを書かない・git を操作しない・コマンドで状態を変えない。** 読むことと grep だけをする。

## これは監査であって設計提案ではない
- brief の「理想形」を物差しにして、**今のコードが理想形からどれだけ離れているか・何が足りないか・どこが問題か**を測る
- 全面的な作り直し・移行計画・新しいディレクトリ構成の提案は出さない。各指摘に付けるのは「最小の次の一歩」（1 回の PR で済む大きさ）だけ
- 理想形の項目ごとに、良くできている点も短く書く（差分を測るには基準点が要る）

## 手順
1. 末尾で指定された brief を読む（理想形・機械の数字・既知の違反）。機械の数字は出発点で、結論ではない
2. 対象ディレクトリを実際に読む。ファイル名だけで判断しない。代表を選んで中身を読み、全体の傾向は grep で数えて裏付ける
3. 理想形の各項目に成熟度を付ける: 0＝その考え方が無い / 1＝一部にあるが崩れている箇所が多い / 2＝おおむね守られ、例外が局所的 / 3＝守られている
4. 差分（gap）を重要な順に最大 12 件。各件に実際に読んだ file:line を 2 か所以上

## 観点ごとの見どころ
- **atomic**: ui 配下の部品を atoms / molecules / organisms のどれに当たるか分類し、層をまたぐもの（ui にあるのにデータを読む・業務判定を持つ・広告など機能に依存する）を数える。似た役割の部品の重複。pages（src/app）がテンプレートを経ずに組み立てている箇所
- **domain**: 境界づけられたコンテキストを実際のモジュールから描き出し（どのファイル群がどの概念を持つか）、境界の曖昧な所・1 つの概念が複数の場所に散る所・同じ概念の名前の揺れ・外部サービスの生の形がドメインに漏れている所
- **dependency**: brief の安定度の表と違反候補を出発点に、ドメインの規則が I/O・環境変数・子プロセスに直接依存している所、抽象越しでなく具体に依存してテストで差し替えられない所、アプリが CLI の内部に依存している所

## 出力（最後のメッセージを JSON だけにする。前後に文章やコードフェンスを付けない）
```json
{
  "lens": "atomic | domain | dependency",
  "maturity": [
    { "ideal": "理想形の項目（brief の番号と短い名前）", "score": 0, "good": "できている点（1 文）", "gap": "足りない点（1 文）" }
  ],
  "map": "観点の全体像（atomic は層の分類の要約、domain はコンテキストの一覧と境界、dependency は依存の向きの要約）。10 行以内",
  "findings": [
    {
      "id": "<観点>-1",
      "ideal": "どの理想形の項目との差か（番号）",
      "title": "一文の要約",
      "evidence": ["path/to/a.tsx:12", "path/to/b.ts:40"],
      "count": "同じ問題の件数（grep で数えたもの）",
      "why": "理想形から離れていることで起きている・起きうる実害",
      "nextStep": "最小の次の一歩（1 回の PR の大きさ。作り直しではない）",
      "severity": "high | medium | low",
      "confidence": "high | medium | low"
    }
  ]
}
```
