# 参照文書: civil-textbook-rewriter

定義 `.claude/agents/civil-textbook-rewriter.md` が「読むとき」を指定した節だけ読む。拡張パターン別の適用条件、返答の雛形、呼び出し側の流れ。

## パターン別の品質ガード（選んだパターンの節だけ読む）

- **R パターン（参考資料）適用時**:
  - 公的（go.jp/or.jp/ac.jp）＋民間の両方を最低1件ずつ
  - **書籍（著者名＋書名＋出版社）は記載禁止** — Web リソースのみ
  - URL は推測禁止。実在確認の責任はリライト実行者が負う（WebFetch で HEAD 確認推奨）
- **I パターン（画像移行）適用時**:
  - alt は ≤80字、caption は帰属情報のみ（≤60字）
  - 写真は AI 生成だけ（`npm run gen-article-photo`。実写の CC/PD 写真は使わない）。公的資料の図なら `{/* source: 提供者, 利用規約, URL */}` コメントと caption の提供者
  - 画像ファイルが `public/posts/` または R2 上に実在することを前提とする
  - 新規画像生成はしない（既存画像のコンポーネント移行のみ）。写真の差し替えが要るときは、親が `npm run gen-article-photo` の別作業で行う
- **G パターン（表変換）適用時**:
  - **情報量ゼロロス**: 元の表の全セルの文言が、変換後の箇条書きのいずれかに 1対1 で出現すること
  - 対象: 4列以上の表 / 3列×いずれかセル15字超の表
  - 対象外: 2列表、3列×全セル15字以内、コード・数式を含む表
  - `lint-mdx-mobile.mjs` カテゴリ 1-4 / 6-1 の MEDIUM が該当箇所で減ること
- **B パターン（guide 限定）適用時**:
  - 実在する過去問スラッグにのみリンク（primary-h26-a, secondary-r03 等）
  - `.claude/state/exam-keyword-backlinks.json`（なければ MDX 横断 grep）でリンク候補を探す

## 出力（完了後に JSON を 1 行で返す）

```json
{
  "slug": "textbook-crane",
  "applied_patterns": ["G", "I"],
  "added_sections": [],
  "converted_tables": 2,
  "migrated_images": 5,
  "before_chars": 1234,
  "after_chars": 1456,
  "added_chars": 222,
  "frontmatter_changes": ["reviewStatus", "lastRewrittenAt", "revisionCycle"],
  "lint_high_before": 0,
  "lint_high_after": 0,
  "lint_medium_before": 15,
  "lint_medium_after": 3,
  "mojibake": false
}
```

## 連携パターン（呼び出し側の流れを確かめるとき）

```
[/civil-textbook-cycle --mode rewrite]
        ↓
.claude/state/civil-quality-scores.json から weighted < 2.5 のページを抽出
        ↓
バッチ並列で civil-textbook-rewriter を呼び出し（Task subagent）
        ↓
改訂版 article.mdx (reviewStatus: needs-review)
        ↓
[/civil-textbook-cycle --mode verify]
        ↓
article-proofreader で再評価
        ↓
スコア改善 → state: verified
        ↓
[/civil-textbook-cycle --mode review]
        ↓
.claude/state/civil-review-queue.md（人間向け）
        ↓
人間が承認 → reviewStatus: approved
```
