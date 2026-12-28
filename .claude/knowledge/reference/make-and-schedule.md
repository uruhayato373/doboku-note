---
title: 作る作業と予約の作業を分ける（全チャネル）
---

# 作る作業と予約の作業を分ける

YouTube（通常動画・ショート）・X・Instagram のどれも、コンテンツを作る作業と、いつ出すかを決めて予約する作業を分ける（2026-12-27・運営者の決定）。作る側は日付を持たず、完成したら保管で止める。出す日は、予約の作業で保管から選んで決める。

## 決まり

- **作る作業は保管まで**。企画・台本・下書き・画像・品質確認までを進め、完成品を保管に置く。公開日時・承認・予約は書かない。
- **予約の作業は週 1 回**。土曜の週次レビューの「保管と予約」で、保管中の本数と一覧を見て、今週出すものをチャネルごとに決める。
- **出すと決めるのは運営者**。エージェントは候補と理由を挙げるところまで。運営者の言葉が無いまま、出すと決めた印（下の表）を書かない。
- **例外は Instagram の「現場の実務」のリールだけ**（2026-12-27・運営者の決定）。検査に通った台本を、`config/ig-genba-reels.json` の規則で週 1 本、日時を付けて投稿待ち（`queued`）へ自動で入れる。投稿の前の承認は今までどおり運営者が Muse で行う。
- **本数の上限・試験日の回避・重複の確認は予約の側の検査**が持つ（1 日・週の上限、同時刻の衝突、二重投稿）。作る本数は縛らない。
- **期限を持つのは、時期を外すと意味がなくなる企画だけ**（模試・直前の確認・出題予想など）。通常動画は企画の行に `deadline`（この日までに公開する）を書く。期限の 21 日前までに保管へ入っていなければ、`npm run check-youtube-plan -- --due` が週次で赤にする。

## 3 つの段階

どのチャネルも同じ 3 つの段階で数える。判定は `scripts/lib/channel-stock.mjs` だけが持ち、`npm run stock`・週次レビューの下書き・管理画面 `/sns?tab=stock` が同じものを読む。

| 段階 | 意味 |
|---|---|
| 保管中 | 完成していて、日時が無く、出すと決めていない |
| 出すと決めた | 日時の案か承認はあるが、まだ予約に入っていない |
| 予約済み | 投稿先の予約か、Muse の投稿待ちに入った |

```bash
npm run stock                 # 全チャネルの本数と、保管中・出すと決めた作品の一覧
npm run stock -- --channel x  # 1 チャネルだけ
```

## チャネルごとの置き場

**YouTube 通常動画**

- 保管中: 台帳の行が `qa_passed` で、画面確認と音声の照合が今の動画で合格している。
- 出すと決める: `config/video-auto-publish.json` の `release.packs` に `{ pack, decidedAt, notBefore, note }` を足す。
- 予約: `npm run youtube-daily -- run`（`release.packs` の作品だけを進める）。手順は [video-factory.md](./video-factory.md)。

**YouTube ショート**

- 保管中: `npm run shorts-factory -- status` の `stocked`（在庫）で、台帳の行に日時が無い。
- 出すと決める: `config/video-auto-publish.json` の `release.shorts` に `{ pack, decidedAt, note }` を足す（作品単位。その作品の在庫を、親の通常動画が予約・公開に進んでから順に出す）。
- 予約: `npm run youtube-daily -- run`。`release.shorts` に無い作品は `registry -- prepare-short` が日時を付けない。

**X**

- 保管中: tweets.md に `<!-- x-stock: <年間の枠 id> -->` の印を書いた日時なしの下書きで、`npm run registry -- import-x` で台帳に `draft` で載り、月次計画に載っていない。
- 出すと決める: 月次計画（`content/sns/x/campaigns/`）に、日時・`frame`・`draft`・`tweet` の行を足し、運営者が `npm run registry -- approve-x-plan` で承認する。
- 予約: `npm run x-schedule-guard -- --queue` が緑のときだけ `publish-x`。手順は [x-post-policy.md](./x-post-policy.md) §11.5。

**Instagram**

- 保管中: `content/sns/instagram/muse-queue/<slug>/post.json` が `status: "stock"`・`plannedAt: null` で、素材が Drive に上がっている。
- 出すと決める: `plannedAt` を書いて `status: "queued"` にする（Muse は `queued` だけを拾う）。
- 投稿: Muse が運営者の承認を得てから行う。手順は `content/sns/instagram/muse-queue/README.md`。
- 「現場の実務」のリールは保管を通らない。土曜の収集の `ig-genba` 段（`npm run ig-genba`）が、投稿済みの記録、続けるかの判定、描画、Drive への配置、投稿待ちへの追加までを行う。止めるときは `config/ig-genba-reels.json` の `enabled` を `false` にする。

## 企画の一覧（通常動画）

`config/channel-annual-plan.json` の `entries` は、通常動画の企画の一覧で、日付を持たない。作る順は、期限のある企画（期限の近い順）、優先度（P1→P3）の順（`npm run video-factory -- status` の末尾）。棚（`slots`）の `window` はその棚の動画が向く時期の目安で、予約の日も本数も縛らない。週の上限（`cycle.weeklyMax`）は、公開・予約した本数にだけ掛かる。

## やらないこと

- 作る段階で公開日・予約日を決めない（題名や本文に日付が要る企画は、期限のある企画として書く）。
- 保管中の本数が多いことを遅れとして扱わない。
- 予約の作業の外で、エージェントが出すと決めた印を書かない（「現場の実務」のリールの自動化だけが例外）。
