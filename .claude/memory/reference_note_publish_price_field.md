---
name: reference_note_publish_price_field
description: "note-publish 系の公開手順と罠。price欄必須(無しは無料公開)・free→paid変換・会員限定公開(is_limited・試し読みライン・プラン会費変更不可)・単発PDF販売記事・有料マガジンのバンドル・量産時の罠・予約投稿と非公開の制約"
metadata:
  type: reference
---

## price 欄
有料判定は `notePricing === 'paid' && price > 0`（`note-publish.mjs`）。**`price:` が無い／0 だと無料で公開される**（2026-07-24 に 21 本が値崩れ）。paid 記事は公開前に `price:` を確認する。既に無料公開した記事は `noteUrl` があると publish が skip するので、`scripts/note/note-convert-to-paid.mjs`（`--list`/`--article` ＋ `--commit`）で有料化する。

- 同じ画像を本文に 2 回貼ると 2 枚目のアップロードが失敗し公開が止まる（別名コピーでも失敗しうる）→ 重複は 1 枚に削る。

## 会員限定公開
note の会員限定は記事タイプ（無料/有料）とは別軸。`notePricing: membership` は `note-publish` が公開範囲を選び、選べなければ公開しない（`--membership-plan "<名>"` でプラン限定）。公開後 `is_limited` を検証し、読めれば exit 5。下書きの再利用は `--use-draft`／`noteDraftId`。
- 公開範囲を選ぶと一次ボタンが「試し読みエリアを設定」になる。ラインを引かなければ全文が会員限定（特典はこれが既定）。
- 検証は public API の `is_limited`（間接推定より確か）。
- 無料の特典マガジンは `note-magazine-create --free`。
- プランの会費・人数制限は一度設定すると変えられず、`--price` は黙って skip する（会員制は撤退済み・プラン操作スクリプトは削除済み）。「参加特典の表示」は自動生成なので手入力しない（5 件で上限）。
- 会員特典記事を全文更新するときの試し読みラインは [[reference_note_update_body_gotchas]]。

## 単発 PDF 販売記事（Kindle 原稿の併売）
1. `note-publish --article <dir>/article.md --commit`（`paidBoundary` で境界。noteUrl/noteId を writeback）
2. `note-attach-file --note <noteKey> --file <dir>/*.pdf --commit`。境界は `--boundary-regex` > 原稿の `paidBoundary` > 既定「試験問題|予想問題」。原稿を逆引きできないと既定になり、PDF 記事では NG で再公開が中断する（ログの「境界=」を確認）。
3. `src/lib/note-magazines.ts` の該当キーを `published: true` + noteUrl → pathspec commit

- published にすると 3 点セットゲートが `img/cover.png` と `#` 付き hashtags（40 以上・標準 90）を要求する。`generate-note-covers.mjs "<slug断片>"` と hashtags.txt の書き換えを先に済ませる。cover.svg も追跡する慣例。
- 公開後は noteUrl があると skip するので eyecatch は publish で再設定できない（公開前に cover を作る）。

## 有料マガジンのバンドル
公開済み・個別有料・別マガジン収録済みの記事も新しい有料マガジンに入れられ、購入者は有料部分まで読める（階層バンドル可）。
`note-magazine-create --dir --commit`（`note掲載文.txt` の setPrice）→ `note-magazine-add-articles --target <key> --from <元magKey>,... --notes <id> --commit`（冪等・101 件で約 20 分なので背景実行）→ 無料の索引記事を収録して landingUrl → `note-magazine-cover` → note-magazines.ts に published・noteUrl（`/m/`）・landingUrl（`/n/`）。照合は `verify-note-magazines`。

## 量産時の罠
- `note-magazine-add-articles` は予約投稿（`reserved`）を収録できない（exit 7）。会員ドリップは公開日の後に手で収録する。
- `inject-magazine-url.cjs <dir>` は `<dir>/<slug>/article.md` しか歩かない。単発の `<dir>/article.md` は直接置換。
- `publish-x` は `## Tweet NN` から次の `## Tweet` までを本文にする。末尾の「予備」節は混入して 280 字超になる → `spare.md` に分ける。
- `generate-note-covers.mjs --help` は無く、引数なし扱いで全 draft を再生成する。
- `note-magazine-membership.json` の `labels` と `packs[id].labels` に同じラベルを書くと二重計上。パック案内記事のラベルは `packs` 側だけ。
- `note-publish` は cover.png が無いと `asset-hydrate`（空き 20GiB 必須）を呼んで止まる。先に cover を生成する。
- `check-magazine-cta:ci` の inline 面は本文 8,000 字以上しか数えない。該当 MDX に `<MagazineCard>` を置くか placement の `top` に載せる。まるごとパックが top を取ると旗艦単品が 0 面になるので別ページの top を確保する。
- 暗記ノートの問数はカバー・H1・SKU title・掲載文に散る。公開前に `grep -c "^Q\. "` で実数に合わせる。
- `refresh-indexes` は `generated_at` 等を毎回動かす。内容差分が無ければ戻して commit に混ぜない。
- `~/Library/Application Support/Claude/vm_bundles/` は容量を食うが運営者のアプリデータなので勝手に消さない。

## 予約投稿と非公開の制約
予約は 30 分刻みで次の枠より前へは動かせず、予約の解除スイッチは無い。特典・有料マガジンに入れたことがある記事は「下書きに戻す」が拒否され、非公開は削除だけ。特典マガジンから外してプランが消えても `is_limited=true` は残り、`note-update-body` は trial-guard で止まる。

関連: [[project_kindle_publishing_launch]] [[project_civil_niji_gakka_line]] [[project_note_write_automation]]
