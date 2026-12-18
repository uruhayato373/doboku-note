# Muse 投稿キュー（Instagram @dobokunotecom）

Muse（Meta の AI エージェント）が読んで Instagram へ投稿するための素材置き場。このリポは素材を作って置くだけで、投稿はしない。投稿は Muse が運営者の承認を得てから行う（Issue #1984・2026-12-18 決定）。

> 移行中: 既存の経路（Business Suite のブラウザ操作 `publish-ig-bs`）で予約済みの投稿が 2027-01-14 まで残っている。Muse で 1 件目が投稿できたことを確かめてから、既存の経路を止める（別のステップ）。予約済み・公開済みの作品はこのキューに入れない（二重投稿になる）。

## 置き場（文字は GitHub、画像・動画はドライブ）

| 何を | どこに |
|---|---|
| 投稿の指定 `post.json`・キャプション `caption.txt` | GitHub: `content/sns/instagram/muse-queue/<YYYY-MM-DD>-<slug>/` |
| 画像・動画（完成品だけ） | Google ドライブ（uruhayato373@gmail.com のマイドライブ）: `doboku-note/制作物/IGキュー/<YYYY-MM-DD>-<slug>/` |

- フォルダ名はどちらも同じ `<YYYY-MM-DD>-<slug>`（日付は投稿予定日・JST）。1 投稿 = 1 フォルダ。
- ドライブの `制作物/IGキュー/` には、投稿できる完成品だけを置く。生成途中のレンダーは今までどおり `制作物/IGレンダー/`（画像）と `制作物/SNS音声動画/`（動画）に残し、混ぜない。
- 画像・動画は Git に入れない（`content/sns/instagram/**` の画像は `.gitignore` 済み）。ドライブの置き場はリポの設定 `config/drive-vault.json` の group `ig-muse-queue` が決め、台帳 `.claude/state/assets/drive-manifest.json` にファイル ID と sha256 が載る。
- `_` で始まるフォルダ（下書き・見本）は対象外。

## post.json

```json
{
  "schemaVersion": 2,
  "status": "queued",
  "account": "@dobokunotecom",
  "format": "carousel",
  "plannedAt": "2027-01-19T20:30:00+09:00",
  "media": {
    "drive": "uruhayato373@gmail.com のマイドライブ",
    "folder": "doboku-note/制作物/IGキュー/<YYYY-MM-DD>-<slug>",
    "files": [{ "name": "00-cover.jpg", "driveFileId": "…", "width": 1080, "height": 1350 }]
  },
  "caption": "caption.txt",
  "title": "…",
  "registryId": "…",
  "source": "…",
  "checkBeforeApproval": [],
  "posted": null
}
```

- `status`: `queued`（投稿待ち）／`posted`（投稿済み）。`posted` なら投稿しない
- `format`: `single`（画像 1 枚）／`carousel`（2〜20 枚）／`reel`／`story`（ストーリーズ 1 枚。1080×1920 の 9:16、文字は上下 250px を避ける）
- `plannedAt`: 投稿予定日時（ISO 8601・+09:00）。目安で、運営者が承認時に変えてよい
- `media.files`: 並び順がそのまま投稿の順。`driveFileId` で読めないときは `folder` と `name` で探す。リールは動画 1 本とカバー画像 1 枚を置き、`role` に `video`・`cover` を書く
- `caption`: 投稿するキャプションのファイル。中身はそのまま投稿する（プレーンテキスト・Markdown として解釈しない）。ストーリーズは `null`
- `linkSticker`（ストーリーズだけ・任意）: リンクスタンプの `url` と `text`
- `highlight`（ストーリーズだけ・任意）: 入れるハイライトの候補（`config/ig-account.json` の `profile.highlights` の名前）。入れるかは承認時に運営者が決める
- `title`・`registryId`・`source`: 人とリポ側の照合用（コンテンツ台帳の ID と元の素材フォルダ）
- `checkBeforeApproval`: 承認の前に運営者へ必ず見せる注意点
- `posted`: 投稿後に `{ "at": "<ISO 8601>", "permalink": "https://www.instagram.com/p/…/", "via": "muse" }` を書く

## 素材の条件（Muse の投稿の制約）

- 画像は JPEG か PNG。1080×1350（4:5）か 1080×1080（1:1）。HEIC・アニメーション WebP は不可
- カルーセルは 2〜20 枚で、全部同じ縦横比・同じサイズ
- リールは MP4 か MOV・1080×1920（9:16）。カバー画像が必須
- 1 ファイル 100MB まで。キャプション 2,200 字まで

## 承認と投稿の手順

1. **Muse の予定タスクが GitHub のキューを見る**: `post.json` の `status` が `queued` のフォルダを、`plannedAt` の早い順に拾う。
2. **ドライブの素材を読む**: `post.json` の `media` にある場所（ファイル ID か、フォルダとファイル名）から画像・動画を読み、`caption.txt` を読む。
3. **二重投稿の確認**: Instagram コネクターで @dobokunotecom の最近の投稿を読み、同じキャプションの 1 行目で始まる投稿が既にあれば投稿せず、運営者に知らせる。
4. **下書きをチャットに出す**: 画像（全枚・順番どおり）・キャプション全文・投稿日時・`checkBeforeApproval` を運営者に見せる。
5. **承認後に投稿**: 運営者がチャットで「投稿して」と明示したときだけ投稿し、投稿の URL（permalink）を返す。直しの指示があれば投稿せず、リポ側で素材を直して置き直す（Muse は素材を書き換えない）。
6. **posted に印**: 運営者が URL をリポの作業セッションへ渡し、セッションが `post.json` の `status` を `posted` にし、`posted` に日時と URL を書いて commit する。

いいね・フォロー・フォロー解除・コメントの自動化はしない。投稿の頻度は年間の枠（`config/channel-annual-plan.json` の `channels.instagram.slots`）に従う。

## リポ側で素材を置く手順

1. 元の素材フォルダ（例 `content/sns/instagram/civil-1/keyword-packs/<作品>/carousel/`）の完成画像を、ローカルの `content/sns/instagram/muse-queue/<YYYY-MM-DD>-<slug>/` へ写す（Git には入らない）。カルーセルは JPEG（品質 92・`sips -s format jpeg -s formatOptions 92`）にそろえる。
2. ドライブへ置く: `node scripts/storage/drive-vault-sync.mjs --group ig-muse-queue --commit`（Drive Desktop のマウントへコピーし、読み直して sha256 を照合し、台帳へ載せる）。
3. クラウドへ上がったのを確かめ、ファイル ID を取る: `node scripts/storage/drive-vault-sync.mjs --group ig-muse-queue --verify --deep --cloud --commit`（rclone で Drive の md5 を照合し、台帳に `driveFileId` を書く）。
4. `caption.txt` を写し、台帳の `driveFileId`・寸法から `post.json` を書く。画像の寸法とキャプションの字数を確かめる。
5. `post.json`・`caption.txt`・台帳 `drive-manifest.json` を commit して push する。Muse が読むのは GitHub 上のファイル（取り込むブランチは運用開始時に決める）。

## 今後の案（未実装）

- 生成処理から直接出す: `scripts/instagram/build-entry-carousel.mjs` に `--muse-queue <YYYY-MM-DD>` を足し、描画後に画像の書き出し・ドライブへの同期・`post.json` の生成までを一度に行う。
- 検査を機械にする: 寸法・縦横比の一致・枚数・字数・`status` の値と、台帳で予約済み・公開済みの作品が入っていないことを見る `check-muse-queue` を作る。
- 台帳への反映: 今は Instagram の公開をコンテンツ台帳（`content/registry/`）へ記録するコマンドが無い。`post.json` の `posted` から台帳の行を published に進めるコマンドを作る。
