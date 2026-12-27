---
name: ig-muse-queue
category: social
description: Instagram の投稿を作って保管し、出すと決めたものを Muse のキューに置く（構成・キャプション・post.json、Codexへの画像・動画の依頼、Driveへの配置、日時を付ける、投稿済みの記録）。Use when user asks to [Instagram に投稿, IG 投稿の準備, ストーリーズを作って, Muse のキュー, 投稿済みにして, /ig-muse-queue].
domain: sns
---

# Instagram の投稿を Muse のキューに置く

このリポは投稿しない。投稿は Muse（Meta の AI エージェント）が運営者の承認を得てから行う。ブラウザで Instagram・Facebook・Business Suite を操作しない（ビジネスポートフォリオが「Meta のルールに違反する自動化」で制限中・Issue #1984）。置き場・`post.json` の形・承認の手順の正本は [muse-queue/README.md](../../../content/sns/instagram/muse-queue/README.md)。

作る作業と予約の作業は分ける（[make-and-schedule.md](../../knowledge/reference/make-and-schedule.md)）。作る作業は手順 1〜7 で、日時を付けずに保管（`status: "stock"`）で止める。日時を付けて Muse に渡すのは手順 8 で、運営者が出すと決めたものだけ。

「現場の実務」のリール（`genba-*`）はこの手順を使わない。土曜の収集が `config/ig-genba-reels.json` の規則で自動で回す。状態は `npm run ig-genba` で見る。台本を足すときは `content/sns/instagram/civil-1/genba-<slug>/reels/` に `storyboard.json`（`evidence` に元記事の文をそのまま写す）と `caption.txt` を書き、`npm run registry -- import-instagram --folder civil-1/genba-<slug> --slot ig-genba-2027 --commit` で登録して、`items` に足す。

## 分担

| 役 | 担当 | 成果物 |
|---|---|---|
| 構成・キャプション | Claude Code | `content/sns/instagram/muse-queue/<slug>/` の `post.json`・`caption.txt`（フォルダ名に日付を付けない。2026-12-27 より前の日付つきのフォルダはそのまま） |
| 画像・動画 | Codex | 完成品をローカルの同じフォルダに書き出し、Drive の `制作物/IGキュー/<slug>/` へ置く |
| 承認・投稿 | Muse | キューを読み、下書きを見せ、承認後に投稿する |
| ハイライト | 運営者 | Instagram アプリで追加（タイトルの変更だけは Muse でもできる） |

## 手順

1. **対象を決める**: 年間の枠（`config/channel-annual-plan.json` の `channels.instagram.slots`）と台帳（`content/registry/publications/instagram/`）を読む。台帳で `scheduled`・`published` の作品はキューにも保管にも入れない（二重投稿）。新しい作品は `npm run registry -- import-instagram --folder <相対フォルダ> --slot <枠>` で個別に登録する。
2. **構成とキャプション**: 元の素材フォルダ（`slides.json` など）から、枚数・順番・キャプションを決めて `caption.txt` を書く（プレーンテキスト・2,200 字以内・価格の直書きと保証表現は書かない）。
3. **Codex に画像・動画を頼む**: 下の「素材の条件」と、出力先（ローカルの `content/sns/instagram/muse-queue/<slug>/`・画像は Git に入らない）、使ってよい既存の描画手段（`scripts/instagram/build-entry-carousel.mjs` など）を渡す。新しい人物の絵が要るときは [キャラクター POP 画像方針](../../knowledge/reference/pop-image-policy.md) に従う。Codex は commit しない（`.git` に書けない）。
4. **受け取りの検査**: 画像を開いて目視し、寸法を `sips -g pixelWidth -g pixelHeight` で確かめる（カルーセルは全枚が同じ寸法）。文字が上下 250px に入っていないか（ストーリーズ・リール）も見る。
5. **Drive へ置く**: `node scripts/storage/drive-vault-sync.mjs --group ig-muse-queue --commit`（マウントへコピーして sha256 を照合）→ 1 分ほど待って `node scripts/storage/drive-vault-sync.mjs --group ig-muse-queue --verify --deep --cloud --commit`（クラウドの md5 を照合し、台帳に `driveFileId` を書く）。不一致 0 を確かめる。
6. **post.json**: 台帳 `.claude/state/assets/drive-manifest.json` の `driveFileId`・寸法から `media.files` を順番どおり書き、`status: "stock"`・`plannedAt: null`・`posted: null` にする（保管。Muse は拾わない）。
7. **commit と push**: `post.json`・`caption.txt`・`drive-manifest.json` だけを明示して commit する。`npm run check-instagram-reels` が保管の置き方（日時なし・素材あり・台帳と二重でない）を見る。作る作業はここまで。
8. **出すと決めたら日時を付ける**（予約の作業・週次レビューの「保管と予約」）: 運営者が出すと決めた保管中の投稿の `post.json` に `plannedAt`（+09:00）を書き、`status: "queued"` にして commit・push し、Muse が読むブランチへ届ける。週の本数は年間の枠（`channels.instagram`）の上限まで。保管中の一覧は `npm run stock -- --channel instagram`。
9. **投稿のあと**: 運営者か Muse から日時と URL を受け取ったら、`post.json` を `status: "posted"` にし、`posted` に `at`・`permalink`・`via: "muse"` を書く。続けて `npm run registry -- record-instagram-posted --folder <slug>`（dry-run）→ `--commit` で台帳を published に進め、両方を commit する。

## 素材の条件

| 形式 | 寸法 | そのほか |
|---|---|---|
| 画像 1 枚（`single`） | 1080×1350（4:5）か 1080×1080 | JPEG／PNG |
| カルーセル（`carousel`） | 全部 1080×1350 | 2〜20 枚・全部同じサイズ |
| ストーリーズ（`story`） | 1080×1920（9:16） | 文字は上下 250px を避ける。動画ならカバー画像が必須 |
| リール（`reel`） | 1080×1920（9:16） | MP4／MOV。カバー画像が必須 |

- 1 ファイル 100MB まで。キャプション 2,200 字まで。HEIC・アニメーション WebP は不可
- Git の画像は使わない（PNG の表紙は Git の 1.5MiB 上限を超える）。カルーセルは JPEG（品質 92）にそろえる

## してはいけないこと

- 投稿・予約・ブラウザでの Meta の操作（運営者か Muse が行う）
- いいね・フォロー・フォロー解除・コメントの自動化
- `posted` の `post.json` を `queued` へ戻すこと（二重投稿になる。直すなら新しいフォルダを作る）
- 運営者が出すと決める前に `plannedAt` を書いて `queued` にすること（作る作業は保管まで。自動で入る `genba-*` だけが例外）
