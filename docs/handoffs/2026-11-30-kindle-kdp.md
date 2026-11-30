# 引き継ぎ：Kindle の年度版の公開（2026-11-30）

方針と規約の正本は [strategy.md](../../content/kindle/strategy.md)、状態と公開予定の正本は `config/products.json`（管理画面 `/product/status?ch=kindle`）。

## 現在の状態

- 本の整形（改ページ・解答の分離・見出しの帯・図の大きさ）は全部 develop に入っている（最後は PR 1798）。EPUB は R2 の `kindle-dist` に最新版がある。
- 承認済みの最初の7冊のうち、c-04-r07・c-05-r07 は審査中（整形を直す前の原稿で提出）。
- 残り5冊（c-06-r07・c-03-r07・c-11-r07・c-02-r07・c-09-r07）は KDP の週の作成数の上限で未提出。

## 次にすること

1. 12/6（日）9:00 JST より後に、残り5冊を提出する（運営者の承認は取得済み）。上限に当たったら止め、通った冊数を記録する。
2. 台帳の公開予定（最初の7冊は 11/30 のまま）を組み直す。以降は週7冊まで。確認は `npm run check-kindle-plans -- --week`。
3. c-04-r07・c-05-r07 が公開されたら原稿を差し替える（運営者の承認が要る）。
4. e-02-h26〜r02 の書き直し（DN-1338）。

提出・価格変更・販売停止は、1冊ずつ運営者の承認を得てから行う。提出前に Kindle Previewer で目視する。

## 運営者に確認すること

- A 系の巻末の note 案内ページを残すか（KDP セレクトの懸念）。
- 「覚えるポイント」の囲みがページをまたぐのを許すか（今は許さない）。

## 別の PC で始める準備

1. `git switch develop && git pull`、`npm ci`
2. R2 の認証情報を、その PC の `.env.local` に置く（git には無い）。
3. EPUB の取得は要らない（2026-11-30〜）。管理画面は表紙・ページ画像を R2 から表示し、`kdp-batch` は R2 から `~/Downloads` へ置いて終わったら消す
4. KDP へのログイン（運営者）：`npm run auth:login -- --service kdp`（ログインの状態は PC ごと）
5. ページ画像は R2 に置く：`npm run kindle-preview -- --id <id>`（どの PC の管理画面でも見られる）
6. 提出：`/kdp-publish`（`npm run kdp-batch -- <id> ...`）

元の Mac にだけあるもの（引き継がない）：一回限りの道具（`.tmp/kindle-reorg`）、`.claude/launch.json` の `admin-kindle` 設定、定期タスク（X 返信・YouTube 予約・週次）。
