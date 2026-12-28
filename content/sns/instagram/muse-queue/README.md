# Muse 投稿キュー（Instagram @dobokunotecom）

Muse（Meta の AI エージェント）が読んで Instagram へ投稿するための素材置き場。このリポは素材を作って置くだけで、投稿はしない。投稿は Muse が運営者の承認を得てから行う（Issue #1984・2026-12-18 決定）。

作る作業と予約の作業は分ける（2026-12-27 決定・[make-and-schedule.md](../../../../.claude/knowledge/reference/make-and-schedule.md)）。作った投稿は日時を付けずに保管（`status: "stock"`）し、運営者が出すと決めたものだけに日時を付けて投稿待ち（`status: "queued"`）にする。Muse が読むのは `queued` だけ。

例外は「現場の実務」のリール（フォルダ名 `genba-*`）で、土曜の収集が週 1 本、描画から `queued` までを自動で行う（2026-12-27 決定・`config/ig-genba-reels.json`）。Muse の下書きと運営者の承認は同じ。

> ブラウザで Instagram・Facebook・Business Suite を操作する旧経路（`publish-ig-bs` など）は 2026-12-18 に削除した（Issue #1984）。Business Suite に予約済みの W1〜W5（2026-12-22〜2027-01-14）は Meta 側の予約のまま公開される。台帳で予約済み・公開済みの作品はこのキューに入れない（二重投稿になる）。

## 流れ（1 枚）

```text
[Claude Code] 対象を決める（年間の枠・台帳）→ 構成とキャプション → caption.txt・post.json（下書き）
      ↓ 素材の条件を渡す
[Codex]       画像・動画を作る → ローカルの muse-queue/<slug>/ に書き出す
      ↓
[Claude Code] 目視と寸法の検査 → drive-vault-sync で Drive の 制作物/IGキュー/<slug>/ へ（クラウドの md5 まで照合）
              → post.json に Drive のファイル ID を書き status: stock（保管・日時なし）→ commit
      ↓ ここまでが作る作業
[運営者]      週次レビューの「保管と予約」で、保管から今週出すものを決める
      ↓
[Claude Code] 決まった投稿の post.json に plannedAt を書き status: queued → commit・push
      ↓
[Muse]        予定タスクが GitHub のキューを見る → Drive の素材を読む → 二重投稿の確認 → 下書きをチャットに出す
      ↓
[運営者]      チャットで「投稿して」→ Muse が投稿し URL を返す（ハイライトへの追加は運営者がアプリで）
      ↓
[Claude Code] post.json を status: posted にし URL と日時を書く → registry -- record-instagram-posted で台帳を published に → commit・push
```

| 役 | 担当 |
|---|---|
| 構成・キャプション・`post.json`・投稿済みの記録 | Claude Code（スキル [ig-muse-queue](../../../../.claude/skills/ig-muse-queue/SKILL.md)） |
| 画像・動画（完成品を Drive の `制作物/IGキュー/<slug>/` へ） | Codex |
| 承認の確認と投稿 | Muse |
| 承認・ハイライトへの追加 | 運営者（ハイライトのタイトルの変更だけは Muse でもできる） |

## 置き場（文字は GitHub、画像・動画はドライブ）

| 何を | どこに |
|---|---|
| 投稿の指定 `post.json`・キャプション `caption.txt` | GitHub: `content/sns/instagram/muse-queue/<slug>/` |
| 画像・動画（完成品だけ） | Google ドライブ（uruhayato373@gmail.com のマイドライブ）: `doboku-note/制作物/IGキュー/<slug>/` |

- フォルダ名はどちらも同じ `<slug>`。1 投稿 = 1 フォルダ。日付は付けない（出す日は後で決めるので、フォルダ名に入れると付け直しで Drive の置き場が変わる）。2026-12-27 より前に作った `<YYYY-MM-DD>-<slug>` のフォルダはそのまま使う。
- ドライブの `制作物/IGキュー/` には、投稿できる完成品だけを置く。生成途中のレンダーは今までどおり `制作物/IGレンダー/`（画像）と `制作物/SNS音声動画/`（動画）に残し、混ぜない。
- 画像・動画は Git に入れない（`content/sns/instagram/**` の画像は `.gitignore` 済み）。ドライブの置き場はリポの設定 `config/drive-vault.json` の group `ig-muse-queue` が決め、台帳 `.claude/state/assets/drive-manifest.json` にファイル ID と sha256 が載る。
- `_` で始まるフォルダ（作りかけ・見本）は対象外。素材がそろうまではここに置き、完成したら `_` を外して保管にする。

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

- `status`: `stock`（保管中・日時なし。Muse は読まない）／`queued`（出すと決めた・投稿待ち）／`posted`（投稿済み）。`posted` なら投稿しない
- `format`: `single`（画像 1 枚）／`carousel`（2〜20 枚）／`reel`／`story`（ストーリーズ 1 枚。1080×1920 の 9:16、文字は上下 250px を避ける）
- `plannedAt`: 投稿予定日時（ISO 8601・+09:00）。保管中は `null`。出すと決めたときに書く。目安で、運営者が承認時に変えてよい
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
6. **posted に印**: `genba-*` は、Muse の「Instagram 週次まとめ」の Issue に載った URL を土曜の収集が読み、自動で記録する。ほかの投稿は、運営者が URL をリポの作業セッションへ渡し、セッションが `post.json` の `status` を `posted` にし、`posted` に日時と URL を書いて commit する。

いいね・フォロー・フォロー解除・コメントの自動化はしない。投稿の頻度は年間の枠（`config/channel-annual-plan.json` の `channels.instagram.slots`）に従う。

## リポ側で素材を置く手順

手順はスキル [ig-muse-queue](../../../../.claude/skills/ig-muse-queue/SKILL.md) にまとめた。要点:

1. Codex が完成画像をローカルの `content/sns/instagram/muse-queue/<YYYY-MM-DD>-<slug>/` へ書き出す（Git には入らない）。カルーセルは JPEG（品質 92）にそろえる。
2. ドライブへ置く: `node scripts/storage/drive-vault-sync.mjs --group ig-muse-queue --commit`（Drive Desktop のマウントへコピーし、読み直して sha256 を照合し、台帳へ載せる）。
3. クラウドへ上がったのを確かめ、ファイル ID を取る: `node scripts/storage/drive-vault-sync.mjs --group ig-muse-queue --verify --deep --cloud --commit`。
4. 台帳 `.claude/state/assets/drive-manifest.json` の `driveFileId`・寸法から `post.json` を `status: "stock"`・`plannedAt: null` で書き、`caption.txt` と一緒に commit する（保管）。
5. 出すと決めたら: `post.json` に `plannedAt` を書いて `status: "queued"` にし、commit・push する。保管中の一覧は `npm run stock -- --channel instagram`。
6. 投稿後: `post.json` を `status: "posted"` にし、`npm run registry -- record-instagram-posted --folder <slug> --commit` で台帳を published に進める（`registryId` が null の投稿は台帳に書かない）。

## Muse の予定タスク（文面案・週 1 回）

```text
毎週月曜 9:00（JST）に、GitHub の uruhayato373/doboku-note の develop ブランチの content/sns/instagram/muse-queue/ を読んでください。
1. 各フォルダの post.json のうち、status が "queued" のものを plannedAt の早い順に最大 3 件選ぶ。"stock"（保管中）と "posted" と、_ で始まるフォルダは見ない。
2. 選んだ投稿ごとに、post.json の media（Google ドライブの driveFileId。読めなければ folder と name）から画像・動画を読み、caption.txt を読む。
3. Instagram の @dobokunotecom の最近の投稿を読み、caption.txt の 1 行目で始まる投稿が既にあれば、その投稿は出さずに「投稿済みの可能性」と知らせる。
4. 残りを 1 件ずつ、画像（全枚・順番どおり）・キャプション全文・投稿予定日時・checkBeforeApproval・（ストーリーズなら）linkSticker と highlight をチャットに出し、承認を待つ。
5. 「投稿して」と言われたものだけを投稿し、投稿の URL と投稿日時を返す。直しを言われたら投稿しない。
6. いいね・フォロー・フォロー解除・コメントはしない。素材やリポのファイルは書き換えない。
7. 週次の「Instagram週次まとめ」の Issue の投稿の表では、投稿日・形式・「キャプションの 1 行目」・投稿の URL を今までと同じ書き方で載せる（リポ側がこの行から投稿済みを記録する）。
キューに queued が無ければ「今週の投稿待ちはありません」とだけ知らせる。
```

## 今後の案（未実装）

- 生成処理から直接出す: `scripts/instagram/build-entry-carousel.mjs` に `--muse-queue <YYYY-MM-DD>` を足し、描画後に画像の書き出し・ドライブへの同期・`post.json` の生成までを一度に行う。
- 検査を機械にする: 寸法・縦横比の一致・枚数・字数・`status` の値と、台帳で予約済み・公開済みの作品が入っていないことを見る `check-muse-queue` を作る。
- 台帳への反映: 今は Instagram の公開をコンテンツ台帳（`content/registry/`）へ記録するコマンドが無い。`post.json` の `posted` から台帳の行を published に進めるコマンドを作る。
