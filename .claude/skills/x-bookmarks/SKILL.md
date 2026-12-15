---
name: x-bookmarks
category: management
description: >
  X（@doboku373）でブックマークした投稿を、土曜の収集が足した台帳 data/x/bookmarks.json の未判定の行から読み、採用・参考・対象外に判定して、採用は backlog の DN カードへ渡す。Use when user asks to [X のブックマークを整理, ブックマークを判定, ブックマーク台帳, /x-bookmarks].
user-invocable: true
domain: sns
---

# /x-bookmarks — X のブックマークを doboku-note の材料にする

運営者が X でブックマークした投稿は、教材・商品・発信に取り入れられそうな工夫の入口として扱う。収集はスクリプト、判定はこのスキル。参考にした仕組みは stats47 の `/x-bookmarks`。

## 前提

- **収集は土曜の収集の段 `x-bookmarks`**（`scripts/x/x-bookmarks-collect.mjs`）。新しいブックマークの本文・引用先・画像・リンク先のページ（題名・本文・撮影）を Drive vault の `Xブックマーク/<日付>/<投稿ID>/` へ置き、台帳に `verdict: "untriaged"` の行を足す。
- ログインを要る収集なので、エージェントのセッションからは動かない。取り直すときは運営者が端末から `node scripts/ops/weekly-collect.mjs --only x-bookmarks`（初回に全件を遡るときは `node scripts/x/x-bookmarks-collect.mjs --all`）。ログインが切れていたら `npm run auth:login -- --service x`。
- **リポジトリは公開。** 台帳に相手のハンドル・本文・画像・引用文・リンク先 URL を書かない（ブックマークは X 上でも本人にしか見えない）。`summary` は自分の言葉で 1〜2 文にする。

## 手順

1. 未判定の行を一覧にする。

   ```bash
   node -e 'const l=require("./data/x/bookmarks.json");for(const b of l.bookmarks.filter(b=>b.verdict==="untriaged"))console.log(b.id,b.driveFolder)'
   ```

2. 各行の原本を Drive で読む。場所は Drive vault のルート（`resolveVaultRoot()`・`scripts/lib/drive-vault.mjs`）に `driveFolder` を足したパス。
   - `post.json`: 本文・`quote`（引用先）・`linkedUrls`
   - `links/<n>/page.json`: リンク先の題名と本文
   - `links/<n>/screen.png` と `images/*.jpg`: 要るときだけ見る

3. 判定を書く。行に `summary`・`kind`・`verdict`・`reason`・`triagedAt`（JST の日付）を足す（型は `scripts/lib/dataset-schemas.mjs` の `XBookmarks`）。

   | verdict | 使う場面 |
   |---|---|
   | `adopt` | doboku-note で具体的に使う。次の手順で DN カードへ渡す |
   | `reference` | 手法や考え方の参考に留める |
   | `not-applicable` | 事業と関係しない（一般の話題・宣伝など） |

   | kind | 例 |
   |---|---|
   | `exam-content` | 過去問・論点・制度改正・解説の見せ方の題材 |
   | `product` | note・ココナラ・Kindle の商品・価格・訴求 |
   | `sns-format` | 投稿・カルーセル・動画の型 |
   | `competitor` | 競合の動き（台帳は `/competitor-review` が扱う。ここでは reference に留める） |
   | `tool-technique` | 制作・運用の道具や手順 |
   | `other` | 上のどれでもない |

   判定は「doboku-note のどのページ・商品・作業がこれで良くなるか」を 1 つ言えるかで決める。言えなければ `reference`。
   方針で保留中のこと（SNS の再開など）は台帳 `config/channel-strategy.json`・判断記録を見て、採用にしない。

4. `adopt` は `npm run backlog -- file` で DN カードを起票し、行に `destination: { "ledger": "backlog", "id": "DN-####" }` を書く。カードの本文にも相手の本文を写さない（Drive の `driveFolder` を書く）。

5. 確かめてからコミットする。

   ```bash
   npm run check-datasets
   git add data/x/bookmarks.json .claude/todo/backlog.md
   git diff --cached --stat
   ```

## 件数が多い週

未判定が 30 件を超える週は、Drive の `post.json` と `page.json` だけを sonnet の 1 回の呼び出しにまとめて渡し、判定の案を表で返させてから、親が `adopt` だけを確かめる。子エージェントを 1 件ずつ起動しない。

## 報告

週次レビューには、判定した件数・verdict の内訳・`adopt` の一覧（要約と DN-ID）を書く。未判定 0 件の週は 1 行で済ませる。
