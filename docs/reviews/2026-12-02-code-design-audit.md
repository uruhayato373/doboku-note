---
title: コードの設計監査（アトミックデザイン・DDD・依存性逆転）2026-12-02
updated: 2026-12-02
---

# コードの設計監査（2026-12-02）

> [!note] この文書の位置づけ
> 理想形（アトミックデザイン・ドメイン駆動設計・依存性逆転と安定依存）を物差しにして、今のコードとの差を測った監査の記録。作り直しや移行計画は扱わず、差分と「1 PR で済む次の一歩」だけを書く。次回は 90 日後に `/code-audit --lens design` で取り直し、成熟度の推移をここに並べる（この文書は次回の報告書に置き換えて削除する）。

## 測り方

- 物差し: `scripts/lib/architecture-rules.mjs` の `DESIGN_AREAS`（3 観点・計 13 項目の理想形）
- 機械の材料: `scripts/code-audit/design-brief.mjs`（1,783 ファイル・import 6,041 件から、モジュールの安定度・安定依存の違反候補・データや I/O を直接持つ部品を数えた）
- 意味の監査: Codex（読み取り専用・reasoning high）が観点ごとに全体を読み、成熟度 0〜3 と差分を出した
- 裏取り: `code-audit-verifier`（Sonnet）が全 18 件の file:line と件数を照合した。実害ありの確認 13・実害小 5・誤り 0
- 成熟度は Codex の採点で、裏取りの対象外（0＝考え方が無い／1＝崩れが多い／2＝おおむね守られ例外が局所的／3＝守られている）

## 成熟度

| 観点 | 理想形の項目 | 成熟度 |
|---|---|---|
| アトミックデザイン | 層の一方向依存 | 2 |
| | 下位層は props だけで描く | 2 |
| | 同じ役割の部品は 1 つ | 2 |
| | ディレクトリから層が読める | **1** |
| DDD | コンテキストのまとまりと境界 | 2 |
| | 判定・計算の一元化 | 2 |
| | ユビキタス言語 | 2 |
| | 外部サービスとの腐敗防止層 | 2 |
| | 型と変換関数によるモデル | 2 |
| 依存性逆転 | 不安定 → 安定の向き | 2 |
| | ドメインの規則と I/O の分離 | 2 |
| | 外部依存の差し替え可能性 | **1** |
| | アプリと CLI 内部の分離 | 2 |

全体として「骨格（共通シェル・共有ライブラリ・資格や商品の正本）はあるが、境界の内側で例外が局所的に残る」段階。いちばん離れているのは、**部品の置き場から層が読めないこと**と、**外部サービスを差し替える口が無いこと**の 2 つ。

## 全体像

- **アトミックデザイン**: atoms（Button・Pill）・molecules（ArticleCard・LinkTile）・templates（PageShell・TwoColumnShell・ToolPageShell）は揃っている。一方 `src/components/ui`（88 ファイル）には、商品や配置を解決する organisms（AffiliateSlot・MagazineHeroCta・CategoryNavCard など）が混ざり、データを直接読む部品が 9 個ある。管理画面は「機能パネル → admin → ui」でおおむね一方向だが、`ui.tsx` が計測固有の判定を持つ。
- **DDD**: 資格・過去問・記事・商品・売上・販売チャネル・計測の各コンテキストに専用モジュールがある。境界の弱点は 3 つで、売上側が生成物（`note-magazines.ts`）を入力にしていること（逆流）、商品 ID の呼び分け（カタログ ID と台帳 ID）の変換漏れ、資格への帰属規則の分岐。
- **依存性逆転**: サイトは app/components → `src/lib` → config の向きで、`scripts/lib`・`src/lib`・`src/components/ui` が最も安定（I≒0.15）。逆向きの依存は共有ライブラリからビルド CLI へ戻る 3 本（過去問台帳・カバー一覧・描画）。外部サービスは Instagram だけ通信と待機を注入でき、note と R2 は具体に固定されている。

## 理想形との差（裏取りで確かめたもの）

### アトミックデザイン

| 差分 | 現状（根拠） | 最小の次の一歩 |
|---|---|---|
| molecule が外部へ取りに行く | LinkCard は表示情報を props で受けても毎回 `getLinkMetadata` を呼ぶ（`src/components/ui/LinkCard/LinkCard.tsx:25`・15 秒のタイムアウト） | 表示だけの部品と取得のラッパーに分け、情報が揃っていれば取得しない |
| 表示部品が業務判定を持つ | 管理画面の Freshness が現在時刻と 1 日・8 日の閾値で状態を決め、色の対応も StatusBadge と二重（`tools/admin-app/src/components/ui.tsx:20-40`・4 ファイル 7 か所で使用） | 判定を lib へ出し、描画は StatusBadge に寄せる |
| 原子層に organisms が混在 | ui 配下の 4 ファイル 5 か所が商品・配置を解決する（`AffiliateSlot.tsx:28` ほか）。データを直接読む ui 部品は 9 個 | まず AffiliateSlot を `src/components/ads` へ移し、配置解決と表示の境界を 1 部品で示す |

実害小として起票しないもの: 年度別過去問表の 2 実装（ExamMatrix・CategoryNavCard。データ源と密度が違い、共有できるのはセル描画だけ）、基準書の章・節ページの記事枠の重複（約 30 行・影響は 2 ページ）。

### DDD

| 差分 | 現状（根拠） | 最小の次の一歩 |
|---|---|---|
| ID の言語が揺れて結合が外れる | 販売台帳の索引はカタログ ID、売上は台帳 ID（bk-*）で引き、`destinationIds` が空になる（`scripts/lib/product-sales.mjs:49,76`） | **修正済み**（PR #1847）。コード監査と設計監査の両方が同じ箇所を指した |
| 売上が生成物の書式に依存（境界の逆流） | `scripts/lib/sales-mapping.mjs:8,35` の 3 関数が `note-magazines.ts` を正規表現で読む（note-sales-fetch・check-sales-mapping が使用） | `scripts/lib/note-catalog.mjs`（PR #1847 で新設）または loadProducts から作る形に置き換える |
| 資格・試験区分の決め方が二系統 | 売上の帰属は正本の qualification・stage、ラインナップとサイトの分類は ID の正規表現（`product-lineup.mjs:42,115`・`src/lib/note-product-classification.ts:19`）。両者の一致は誰も検査していない | 正本の qualification・stage と規則の分類結果を照合する関数を足し、商品の検査に組み込む |
| ココナラの資格帰属が 2 実装 | 事業計測は serviceId の接頭辞と grade の直書き（`business-direction.mjs:445-449`）、資格別集計は規則（`sales-by-qualification.mjs:53`） | 受注から資格を解く共通関数を 1 つ作り、両方から呼ぶ |
| 価格モデルが表示文の中にある | note の価格を金額へ戻す解析器が 3 つあり受理条件が違う（`product-registry.mjs:374`・`note-single-price.mjs:15`・`product-note-derive.mjs:103`）。スキーマも価格を金額型で縛っていない | 共通の価格変換関数を作り 3 か所を置き換える（工事数の解析は分ける） |
| 外部 API の腐敗防止層が薄い | GA4 の変換が dateRange 列しか検査せず、未知の期間は base、欠けた数値は 0 にする（`scripts/lib/growth-pack.mjs:36-73`）。取得側は例外が無ければ ok | 必須列・期間値・数値を入口で検証し、不正は取得失敗として返す |

実害小として起票しないもの: 年度の正規表現が 3 ファイルで桁数が違う（現行の slug では食い違わない。`examYearIn` を使えば足りる）。

### 依存性逆転

| 差分 | 現状（根拠） | 最小の次の一歩 |
|---|---|---|
| アプリが CLI の標準出力に依存 | 管理画面の note 表示が CLI を同期起動し標準出力の JSON を読む（`tools/admin-app/src/lib/note-sync.ts:45`・`note-status.ts:75`。最大 120 秒） | 同期計画の生成を共有関数に出し、管理画面は非同期で呼ぶ（同期の呼び出しが残るのは DN-1377 で扱う。一覧の表示は索引から読む形に直し済み） |
| 共有ライブラリが CLI へ逆依存 | カバーの一覧が生成 CLI から定義を読み、CLI は一覧を読む循環（`scripts/lib/note-cover-inventory.mjs:97`） | マガジンの定義だけを副作用のない共有モジュールへ出す |
| 記事取得が具体の S3 に固定 | `src/lib/docs.ts` が S3 のコマンド生成と送信を直接持ち、公開判定がローカルと R2 の 2 経路に分かれる | 本文の取得を `readPost` として注入できるようにし、公開判定を 1 関数にまとめる |
| note API を差し替える口が無い | `scripts/lib/note-api.mjs` は通信も待機も spawnSync 固定。差し替えられるのは 1 経路だけ | 取得関数に `requestJson`・`sleep` の任意引数を足し、偽の応答でテストする |

実害小として起票しないもの: 過去問台帳が渡された root を無視してビルド CLI の固定ルートを読む（root を渡す呼び出し元が今は無い）、資格の配色の解決が描画モジュールに依存する（利用者がすべて描画系）。

## 起票

起票したカードは backlog の [DN-1374]〜[DN-1378] を参照（観点ごとに次の一歩を最大 3 つずつ束ねた。作り直しのカードは作らない）。
