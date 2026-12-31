---
paths:
  - "content/note/**"
  - "content/sns/**"
  - "content/kindle/**"
  - "content/coconala/**"
  - "content/registry/**"
---

- YouTube・Instagram・X の公開の事実（ID・状態・予定・外部 ID・承認・素材の参照）の正本はコンテンツ台帳 `content/registry/`（[content-registry.md](../knowledge/reference/content-registry.md)）。書き手は `npm run registry`・`npm run media` だけで、手で編集しない
- **有料記事は全部、原稿に有料境界の位置（frontmatter の `paidBoundary`）を書く**（2026-11-30 に統一・`check-note-price-consistency` の L0 が止める）。価格や本文を note へ反映したら、無料プレビューを公開 API で確かめ、ずれた記事だけ `note-reanchor-boundary` で付け直す（`note-article-price-sweep` は [6] で自動で行う）
- **note の公開状態の正本は記事の frontmatter（`noteId`・`noteStatus`）**で、台帳は note を持たない。未公開の記事と公開の前に足りないものは `npm run note-unpublished` で出す（frontmatter を手の正規表現で読まない・CRLF を読み落とす）

表紙・商品サムネイルの新規制作／改修は [キャラクターPOP画像方針](../knowledge/reference/pop-image-policy.md) と `/create-pop-image` を使う。媒体の安全域と公開手順は各正典に従う。


# 販売・集客チャネルの制作物（note / SNS / Kindle / ココナラ）を扱うときの規約

サイト記事（`content/site/`）とは別系統。各チャネルの真実源を先に Read してから書く。CLAUDE.md §8「提案の前に現物を確認する」はここで最も効く（既存 CTA・公開状態・価格は必ず実物で裏取り）。

## note（content/note/**）

- 索引と戦略の入口 → `content/note/README.md`（試験別構造・戦略 SSOT 体系）。戦略・Red Line・価格企画の真実源は各試験の `noteコンテンツ計画.md`、**実価格・noteUrl は `src/lib/note-magazines.ts`**（2級土木は `config/products.json` が正本で `npm run product` で書き換える。サイト側 CTA の配線は `src/lib/magazine-placement.ts`）
- 記事を公開レベルへ引き上げる 10 工程（網羅性照合／過去問配置／図版／カバー／e-gov リンク／段落分割／検証） → [note-publish-enhancement.md](../knowledge/reference/note-publish-enhancement.md)
- 記事**内部**の構成テンプレ（売れる 9 型＋5 ステップ骨格） → [note-selling-structures.md](../knowledge/reference/note-selling-structures.md)
- 記事**間**の導線（L1 全資格サイトマップ / L2 資格別もくじ / L3 記事内 CTA） → [note-funnel-architecture.md](../knowledge/reference/note-funnel-architecture.md)。機械可読は `config/note-funnel.json`、監査は `audit-note-funnel` スキル／`npm run check-note-funnel`／`note-funnel-auditor`
- 総監 記述式の模範論文レビュー（字数→散文性→監理可能性→専門度→白書根拠の 9 ステップ、各施策 600 字以内が最優先） → [note-essay-review-checklist.md](../knowledge/reference/note-essay-review-checklist.md)
- 公開状態の照合（`npm run verify-note-magazines`・note public API・会社 PC プロキシは `curl --ssl-no-revoke`） → [note-api-verification.md](../knowledge/reference/note-api-verification.md)
- 図解 SVG/PNG（`content/note/**/img/figure-*`） → [note-svg-policy.md](../knowledge/reference/note-svg-policy.md)。カバー画像は [note-cover.md](../knowledge/design-system/note-cover.md)
- 施工経験記述の解答欄の割り振り（1 級=(1)検討項目/(2)対応処置・評価、2 級=(1)課題/(2)検討項目と対応処置） → `npm run check-keiken-answer-split` が止める
- note 記事の走査は `/^article(-[^/\\]+)?\.md$/`（型別 `article-*.md` を落とさない）。note は HTML 非対応。販売履歴のある有料記事を下書きへ戻さない（差し替えは新規＋入替）
- 売上の記録 → [sales-tracking.md](../knowledge/reference/sales-tracking.md)（`/record-sales`・`npm run note-sales-fetch`）

## SNS（content/sns/**: instagram / x / youtube）

- 戦略と動線 → `docs/marketing/01_SNS集客戦略.md` と `docs/marketing/02_チャネル動線設計.md`。旧 v7 の Instagram 一次制作・IG Reels からの Shorts 派生は 2026-11-01 に終了。現行の公開対象は台帳と [Instagram 投稿素材 README](../../content/sns/instagram/README.md) で確認する
- 投稿画像（IG/X/Shorts のキャンバス・スワイプ方向・記号統一） → [sns-image-policy.md](../knowledge/reference/sns-image-policy.md)。6 切り口（結論/理由/体験/反論/数字/ハウツー）と `angle` → [content-angle-policy.md](../knowledge/reference/content-angle-policy.md)・[.claude/shared-policy/REPURPOSE.md](../shared-policy/REPURPOSE.md)
- Instagram: 投稿は Muse（Meta の AI エージェント）が運営者の承認後に行い、このリポは素材をキューに置くまで（`/ig-muse-queue`・[Muse 投稿キュー README](../../content/sns/instagram/muse-queue/README.md)）。構成・キャプションは Claude Code、画像・動画は Codex、ハイライトは運営者がアプリで足す。例外は「現場の実務」のリール（`genba-*`）で、土曜の収集が `config/ig-genba-reels.json` の規則で週 1 本を投稿待ちへ自動で入れる（2026-12-27）。ブラウザで Instagram・Facebook・Business Suite を操作しない（2026-12-18・Issue #1984）。旧カルーセルパックの [設計記録](../knowledge/reference/ig-carousel-skill.md) と旧Reels派生は現行の投稿候補にしない
- X → [x-post-policy.md](../knowledge/reference/x-post-policy.md)（280 weighted・試験別ベースタグ・5 軸ルーブリック。凍結対策 §11＝重複/連投/一括予約回避）。自投稿の反応の自動取得は 2026-12-31 から停止（公開の確認は X の画面・§9.1）。過去分の集計は `npm run x-own-metrics -- --report`（中央値で読む）
- YouTube Shorts は動画パックから制作し、UTM・文面・画像・完成レンダーを照合する → [video-content-policy.md](../knowledge/reference/video-content-policy.md)
- マスコット「doboku-note 先生」素材 → [character-asset-policy.md](../knowledge/reference/character-asset-policy.md)。`/links` リンクハブ（SNS bio 用・UTM 設計） → [links-hub.md](../knowledge/reference/links-hub.md)
- 投稿済みバイナリ（reels wav/mp4・Shorts mp4）の退避 → [sns-archive-policy.md](../knowledge/reference/sns-archive-policy.md)（Google Drive vault・`drive-vault-sync --group sns-archived-media`）
- 動画パック → [video-content-policy.md](../knowledge/reference/video-content-policy.md)。ゲート `npm run check-video-content`、レンダー `npm run render-longform`、公開実体の照合 `npm run check-video-publication`
- 投稿 URL がローカル doc-meta-index と一致するか `check-sns-urls`（公開＋refresh 済みなら deploy 前でも結線可）

## Kindle（content/kindle/**）

- 戦略 `content/kindle/strategy.md`。書籍 spec と前付けは `kindle-book-composer`、入稿は `kdp-operator`（`/kdp-publish`）、監査は `kindle-book-qa`
- 修正版は既存を差し替える（新規作成しない）。提出後は ASIN を catalog に即記録
- EPUB の章名/frontmatter 印字と BOM → `npm run check-kindle-epub-leak`。KDP カテゴリ未登録 → `npm run check-kdp-category-coverage`。ロイヤリティ取得 → `npm run kdp-report`、期限監視 → `npm run check-kdp-report-freshness`

## ココナラ（content/coconala/**）

- ココナラ運用 SSOT（受注 E2E・KPI の read-only 自動取得・休止/再開/アーカイブ・捏造 NG・外部誘導 NG・**返信送信は運営者**） → [coconala-operations.md](../knowledge/reference/coconala-operations.md)。カタログ `src/lib/coconala-services.ts`。ブログ記事 → [coconala-blog-policy.md](../knowledge/reference/coconala-blog-policy.md)
- 売れる型は note-selling-structures.md を横断で参照する（誠実証明のガードレール必須）
