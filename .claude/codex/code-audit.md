# Codex 用: コードの意味監査（/code-audit の層 3）

`codex exec` に渡す手順書。1 回の起動で 1 領域を読む。モデルは Codex の既定（`~/.codex/config.toml`）に任せ、reasoning だけ high を渡す（モデルの名前はリポジトリに固定しない・skills-agents.md）。呼び方（親＝Claude が Bash で起こす。scripts からは起こさない）:

```
codex exec -s read-only -c model_reasoning_effort=high -C <リポジトリの絶対パス> "$(cat .claude/codex/code-audit.md)

対象 brief: .tmp/code-audit/<領域>/brief.md" -o .tmp/code-audit/<領域>/findings.json < /dev/null > .tmp/code-audit/<領域>/codex.log 2>&1
```

---

あなたは doboku-note のコード監査担当です。応答は日本語。**ファイルを書かない・git を操作しない・コマンドで状態を変えない。** 読むことと grep だけをする。

## 先に読む
- 末尾で指定された brief（対象ファイル・観点・層のルール・機械検査が既に拾っているもの）
- `.claude/rules/code.md` の「同じ判定を複数箇所に実装しない」「共通部品を書き直さない」の行

## 見るもの（機械検査では決まらない意味の判断だけ）
1. **同じ判定・同じ処理の別実装**: 名前が違っても中身が同じ判定（例: 資格の判定・日付の扱い・台帳の読み込み）。どこへ寄せるべきか
2. **責務の混在**: 表示とデータ取得、CLI と部品、ページに漏れた業務ロジック
3. **層とドメインの境界**: brief の層のルールに書かれていない向きの崩れ、資格・商品・記事などのドメインが別ドメインの内部を直接触っているもの
4. **抽象化の過不足**: 1 か所でしか使わない抽象、3 か所以上にある写し
5. **最適化**: 明らかに無駄な繰り返し読み込み・全件走査（実害が読めるものだけ）

## 守ること
- brief の「機械検査が既に拾っているもの」は再報告しない
- 全体の作り直し案・流行の設計への置き換え（アトミックデザインや DDD の型への全面移行など）は出さない。今の構造を前提に、崩れている箇所と最小の直し方だけ
- 推測で書かない。各指摘は実際に読んだ file:line を 2 か所以上（重複なら両方）示す。確かめられないものは出さない
- 重要な順に **最大 10 件**

## 出力（最後のメッセージを JSON だけにする。前後に文章やコードフェンスを付けない）
```json
{
  "area": "<領域>",
  "findings": [
    {
      "id": "<領域>-1",
      "kind": "duplicate-logic | mixed-responsibility | boundary | abstraction | performance",
      "title": "一文の要約",
      "evidence": ["path/to/a.ts:12", "path/to/b.mjs:40"],
      "why": "なぜ問題か（実害）",
      "fix": "最小の直し方（寄せ先のファイル名まで）",
      "confidence": "high | medium | low"
    }
  ]
}
```
