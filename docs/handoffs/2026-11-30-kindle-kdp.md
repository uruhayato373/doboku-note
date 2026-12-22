# 引き継ぎ：Kindle の年度版の公開（2026-11-30）

方針と規約の正本は [strategy.md](../../content/kindle/strategy.md)、状態と公開予定の正本は `config/products.json`（管理画面 `/product/status?ch=kindle`）。

## 現在の状態

- 本の整形（改ページ・解答の分離・見出しの帯・図の大きさ）は全部 develop に入っている（最後は PR 1798）。EPUB は R2 の `kindle-dist` に最新版がある。
- 承認済みの最初の7冊のうち、c-04-r07・c-05-r07 は審査中（整形を直す前の原稿で提出）。
- 残り5冊（c-06-r07・c-03-r07・c-11-r07・c-02-r07・c-09-r07）は KDP の週の作成数の上限で未提出。

## 次にすること

1. 2026-12-01 に方針を変えた: 建設部門二次を 11 科目とも 3 年ごとの 2 巻（必須科目I なし）に分け、ほかの本は今の形で売り続ける（`content/kindle/strategy.md` §1・§2）。下の旧 R07 の 5 冊は出さない。
2. 12/14 の週から週に 1 科目の 2 巻を出す（土質が最初）。提出の前に運営者が管理画面で目次を確認し、KDP のオンラインプレビューアで端末表示を確かめる。
3. 12/6（日）9:00 JST より後に、台帳の予定の順に週 2 冊を提出する。上限に当たったら止め、通った冊数を記録する。確認は `npm run check-kindle-plans -- --week`。
4. 済み: 1級一次の解説を書き直し、`e-02` の原稿を差し替えて再出版した（2026-12-22）。

提出・価格変更・販売停止は、1冊ずつ運営者の承認を得てから行う。提出前に、管理画面の目次と KDP のオンラインプレビューアで目視する。

## 運営者に確認すること

- A 系の巻末の note 案内ページを残すか（KDP セレクトの懸念）。
- 「覚えるポイント」の囲みがページをまたぐのを許すか（今は許さない）。

## 別の PC で始める準備

1. `git switch develop && git pull`、`npm ci`
2. R2 の認証情報を、その PC の `.env.local` に置く（git には無い）。
3. EPUB の取得：`npm run asset-hydrate -- --group kindle-dist`
4. KDP へのログイン（運営者）：`npm run auth:login -- --service kdp`（ログインの状態は PC ごと）
5. ページ画像が要るときは作り直す：`npm run kindle-preview -- --id <id>`
6. 提出：`/kdp-publish`（`npm run kdp-batch -- <id> ...`）

元の Mac にだけあるもの（引き継がない）：ページ画像（`.tmp/kindle-preview`）、一回限りの道具（`.tmp/kindle-reorg`）、`.claude/launch.json` の `admin-kindle` 設定、定期タスク（X 返信・YouTube 予約・週次）。
