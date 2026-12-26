---
name: reference_book_sources_drive_vault
description: "Google Drive vault。書籍文字起こしの移設先と構造・ストリーミングマウントの罠(stat 16MiB・アップロード中ECANCELED)・Drive MCP でバイナリ送信不可・launchd からは読めない(-11)／Drive 台帳のずれの罠（Google Drive 本体停止で ETIMEDOUT・同時書き込みで更新が消える・CI は手元を見ず WARN に沈む）と直し方"
metadata:
  type: reference
---

`content/sources/textbook/**` の文字起こし本文（.md/.html/派生図版）は 2026-08-27 に public repo
の git 追跡から外し、Google Drive の private vault へ移設した。理由: doboku-note repo は public で、
書籍の文字起こしをそのまま追跡するのは著作権上のリスクだった。

**2026-09-08 に `文字起こし/` は廃止し、各資料の `ocr/`（原資料PDF 配下）へ統合済み。現行構造の正本は asset-storage-policy.md と Drive の README.md。以下は統合前の記録。**

**2026-09-05 時点の Drive 構造（日本語化・1 階層へ簡素化）**。マウント先は
`~/Library/CloudStorage/GoogleDrive-uruhayato373@gmail.com/マイドライブ/doboku-note/`:

```
doboku-note/
├── README.md                       # Drive を開いた人向けの貼り紙
├── 文字起こし/                     # 旧 private-sources/textbook/
│   └── 共通仕様書/{整備局}/
└── 原資料PDF/                      # 旧 references/
    ├── 白書/ 資格試験/ 書籍/
    └── 共通仕様書/{整備局}/         # 地方整備局 10 局
```

- `文字起こし/` 直下の名前は `content/sources/textbook/` 直下と 1 対 1。**ここを変えると復元手順が壊れる**
- `資格試験/` 直下にあった完全一致の重複 4 dir（156MB・84 ファイル）と Word の `~$` 一時ファイル
  12 個は 2026-09-05 に削除済み（正本は `資格試験/１級土木施工管理技士/` 配下に現存）。
  同日、`資格試験/１級土木施工管理技士/` に埋もれていた共通仕様書を `共通仕様書/` へ独立させ
  地方整備局ごとに整理（近畿だけ二重だった PDF 2 本・文字起こし 36 件も削除。証跡 zip と
  qa-report.md は正本へ退避）。整理後は計 905 ファイル
- **`文字起こし/共通仕様書/` だけ `content/sources/textbook/` に対応先が無い**（1 対 1 の例外）。
  成果物は `content/site/standards-articles/` として公開済み。`build-standard-articles` の入力は
  repo 側の `content/site/standards-library/catalog.json` で Drive パスは見ない＝移動で壊れない
- Drive はストリーミングマウント。**`stat` のサイズは cloud-only ファイルだと 16MiB の
  プレースホルダを返す**（実サイズは `wc -c`）。サイズ比較で重複判定するときに嵌まる
- ローカルの実体は削除していない（untrack のみ）。この Mac では従来の読み手はそのまま動く
- 各サブディレクトリの `README.md` だけは git 追跡を継続（案内用）
- git 履歴には旧コミットの内容がまだ残っている（force-push は複数セッション並行環境で危険なため未実施）
- 構造の SSOT は [[reference_civil_pdfs]] が併記する asset-storage-policy.md §1-1。土木奥義（基準類696本）は移動せず現位置

---

## launchd から起動した処理は Drive の中身を読めない（2026-11-14 実測・対処済み）

土曜の収集（launchd `com.doboku-note.weekly-review`）の note 同期が、10/31・11/8・11/14 と配布 PDF の読みで `Unknown system error -11`（EDEADLK）を出し、PDF の要る記事を全部翌週へ回していた。カバーを Drive へ書く処理も落ちていた。原因は 2 つ重なっていた。
- **取り寄せの禁止**: launchd の処理は、未ダウンロード（`ls -lO` が `dataless`）のファイルの取り寄せが既定で禁止（`getiopolicy_np(3,0)` が 1。対話セッションは 2）。open は通り read が EDEADLK になる。`setiopolicy_np(3,0,2)` で許可にすると子プロセスにも引き継がれる。`scripts/scheduled/weekly-review.sh` の冒頭が python3 で切り替えて自分を起動し直す。
- **プライバシー保護**: `/bin/bash` と node の実体（`/opt/homebrew/Cellar/node@22/<版>/bin/node`）にフルディスクアクセスが要る（無いと open が `Operation not permitted`）。運営者が 2026-11-14 に付けた。**node の版が上がると場所が変わり、付け直しが要る**。
- **Drive の停止ではない**: `note-sync-routine.mjs` の「3 件続けて失敗したら Google Drive を再起動」はこの原因には効かない。
- **確かめ方の罠**: `wc -c < file` は読まずにサイズを返すので、読めた証拠にならない。node か cat で実際に読む。
- **How to apply:** launchd の処理で Drive の読み書きが -11 か Operation not permitted で落ちたら、`launchctl submit -l <label> -- /bin/bash <1 ファイル読むスクリプト>` で再現し（終わったら `launchctl remove <label>`）、iopolicy の値とフルディスクアクセスの登録（node の版）を見る。

---

## アップロード中のマウント読みは ECANCELED

2026-09-05、`drive-vault-sync --verify --deep --cloud`（マウント読み 11,898 件）と `--from-r2 --dedupe-by-sha`
（既存 PDF 157 本のハッシュ化）が **どちらも `ECANCELED: operation canceled, read` で即死**した。
原因は Drive クライアントの未送信バックログ（vault 17,984 件のうちクラウドには 8,061 件しか届いていなかった）。
アップロード中はマウント経由の読みが不安定になる。

**待ち方**: `rclone size doboku-gdrive:doboku-note --json` の `count` と、マウント側の
`find <vault> -type f -not -name .DS_Store | wc -l` が一致するまで 5 分おきに見る（Monitor で 20〜30 分無変化は
停滞として通知）。速度は 36〜150 件/分と大きく揺れ、1 万件で 1〜2 時間かかった。
追いついた直後の照合は 20,078 件すべて 1 発で通った。

**順序**: 読むだけの照合を先に、マウントへ書く同期を後に（書いた瞬間からまた送信が始まり読みが不安定になる）。
rclone リモート `doboku-gdrive` は drive.readonly スコープなので代替アップロード経路には使えない。

関連: [[project_asset_audience_routing]]

---

## Drive MCP でバイナリをアップロードできない

Drive MCP `create_file` はバイナリに `base64Content` が要るが、filesystem MCP の読み出し上限が約 25K chars のため PNG 等（IG カルーセル 1080×1350 で 57〜152KB＝76K〜203K chars）は context に載せられず送れない。テキストは `textContent` 経由で可（caption.txt 等）。

代替: ①ブラウザで drive.google.com へ手動ドラッグ＆ドロップ ②OAuth スクリプト（`C:\tmp\upload-to-drive.mjs`・gemini-cli の公開 installed-app 資格を流用・drive.file スコープ・REST マルチパート。**client_id/secret の値はリポジトリにも memory にも書かない**＝GitHub push protection が止める）③git 管理のまま Mac 側で使う。確立済み運用: PNG は git commit で保持、caption.txt のみ MCP で Drive へ。

**取り戻し（--pull）の範囲（2026-10-10）**: `--pull --path content/sources/books/` のように接頭辞を広く取ると、書籍のページ画像まで数百枚取り寄せる（701 枚で止めた）。group 単位なら `--pull --group <group id>`（例: `reference-book-coverage`）で絞る。DN-0631 で `--pull` も既定は dry-run（件数と合計サイズを出すだけ）になり、書くのは `--commit` を付けたときだけ。

**書籍の網羅の確認（2026-10-13）**: 「教材は全部画像化・文字起こし済みか」は `npm run reference-book-status`（`--reasons`）か管理画面の教材の詳細を先に見る。画像にしていない原本ページの理由は `config/reference-sources.json` の `excludedPdfPageRanges` が正本で、`book-manifest.json`（git と Drive は同じ中身）の `sourceFiles[].excludedPdfPageRanges` にも写っている。`pages[]` だけを見て「理由が無い」と報告し、記録済みの除外（主任技士 2024 の高画質再スキャン 120 頁・Kindle のレビュー画面など）をページ画像で確かめ直した（その後「Drive には載らない」とも誤って書いた。どちらも欄を読まずに断定した）。文字起こしの残りは `bookBundle.ocrPending`（追うカードか理由）に書き、無いと `check-reference-book-pages`（CI）が止める。

**vault 外の「土木奥義」（2026-10-13）**: マイドライブ直下 `土木奥義/` は兵庫県の土木部局の実務資料（約 110 資料・950 ファイル。道路・河川管理、占用・工作物許可、重要調整池、漁港など）。公開の法令・基準／市販の解説書／公開を確かめられない県の資料（「職員用内部資料」明記の Q&A・通知集・事務の手引など）が混在する。扱いと使う資料の台帳 id は `docs/strategy/12_シリーズ方針.md`。内部資料は記事の根拠にしない。

## Drive台帳のずれ（旧 reference_drive_vault_ledger_drift）

2026-10-10 に quality:audit:ci の手元 FAIL 4 件（past-exam-inventory・asset-storage・drive-vault・reference-book-pages）を追って分かったこと。

- **Google Drive の本体アプリが止まっていると、マウントの read が全部 ETIMEDOUT**（File Provider の拡張だけが動いている）。`pgrep -fl "Google Drive.app/Contents/MacOS"` が空なら `open -a "Google Drive"`。20 秒ほどで読めるようになる。起動直後は取り込みが混むので、大量に読む処理は少し待つか資格・フォルダ単位で回す。
- **Drive 台帳（drive-manifest.json）の同時書き込みで更新が消える**: 書き手は台帳を読んでから丸ごと書き戻していた。9/9 夜に書籍の取り込みと動画の作り直しが重なり、動画 2,618 本の台帳が初回退避（9/5〜6）のまま残った。#963 で lock＋差分の重ね書きにした（DN-0656）。症状は「手元に無く、Drive の中身が台帳と違う」が 1 つの日付に固まること。直し方は Drive の実体が新しい版なら `drive-vault-sync --group <g> --from-vault --commit`（Drive へは書かず台帳だけ直す）。
- **CI は手元を見ないので、Drive 未登録は WARN に沈む**（過去問 2,112 本が CI では WARN のまま読まれなかった）。手元で FAIL が出たら「環境のせい」で片づけず中身を見る。
- **`drive-vault-sync --commit` は `--force` が無くても、台帳と中身が違うファイル（local-newer）の Drive 側を上書きする**。未登録分だけ直すときは `--path <ファイル>` で 1 本ずつ回す。R2 側は `asset-offload --only-new`。
- 大きな検査は抜き取り（check-drive-vault）なので、不一致は回すたびに違うファイルが出る。全件は `drive-vault-sync --group <g> --verify --deep --out <一致一覧>` で、不一致は台帳から一致一覧を引いて出す。

関連: [[reference_book_sources_drive_vault]] [[reference_shared_worktree_autostash_hazard]]

## Drive の読み取りが即 ETIMEDOUT のときの pre-commit（2026-10-22）
Google Drive のアプリが不調だと、保存庫のファイルの読み取りが 0〜2ms で ETIMEDOUT を返し、pre-commit の check-content-series が落ちる（一覧は読めるのに中身が読めない）。CI は Drive なしでこの照合を飛ばすので、`DOBOKU_DRIVE_VAULT=/nonexistent-vault` を付けて CI と同じ条件で検査とコミットができる。Drive のアプリの再起動で直る見込み（再起動は運営者）。

## 素材を消すときの巻き込み（2026-11-07）
作品ごとのフォルダで Drive の素材を消すと、残す動画の `pop-image.json` などが別の作品の素材を指しているものまで消える（25 件をゴミ箱から戻した）。消す一覧を作ったら、`git ls-files` の文書を `.tmp/media/` の参照で検索して除く。`rclone backend untrash` はフォルダ単位で、一覧に無い過去のゴミ箱の分も戻るので、戻したあとで実物を一覧して再度ゴミ箱へ移す。`rclone config` の scope が `drive.readonly` だと削除は 1 件ずつ失敗するので、先に 1 件で試す。

## local-newer の --force は向きを確かめてから（2026-11-24）
check-drive-vault の local-newer（手元と台帳の sha256 が違う）は「どちらが新しいか」を見ていなかった。案内どおり 95 件を `--path … --commit --force` で上げたら、27 件は手元の方が古く、直した vault の版（総監の文字起こし・マガジンのカバー 24 枚・配布 PDF など）を古い版で上書きした。上げる前に、手元の更新日時と台帳の `verifiedAt`／`syncedAt` を比べる（#1735 で検査が vault-newer を分けて `--pull` を案内する）。戻し方: 上書き前の台帳（`git show <commit>~1:.claude/state/assets/drive-manifest.json`）の md5 と一致する版を、Drive API の版の履歴（`files/<id>/revisions?fields=revisions(id,md5Checksum)` → `revisions/<id>?alt=media`）から取り寄せる。トークンは `rclone config dump` の doboku-gdrive。ファイル ID は `rclone lsjson doboku-gdrive:doboku-note/<vaultRel>`。Drive MCP の download は過去の版に未対応。rclone の共有の窓口は 1 分あたりの上限が低いので、1 回 4 秒空け、403 は待ってやり直す。
- **上げるときも `--path` で絞る（2026-12-26）**: `drive-vault-sync --group <g> --commit` は、頼まれた数枚だけでなく手元にある group の全件を上げ、手元の日付が新しい古い版で Drive の版を上書きしうる。数枚だけなら `--path <接頭辞>` で指し、先に dry-run の件数を見る。
