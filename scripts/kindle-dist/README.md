# scripts/kindle-dist/

KDP 提出用に**制作完了した Kindle 配布物（EPUB＋表紙）**の手元のキャッシュ。正本は **private R2（`kindle/dist/`）で git には載せない**（DN-0562・2026-10-12・`.gitignore` 済み）。冊数と状態は `config/products.json` の Kindle の書籍が真実源。

手元に置いておく必要はない（2026-11-30〜）:
- 管理画面は手元に無い表紙・ページ画像を R2 から表示する（`/media/kindle`・`/media/kindlepreview`）
- KDP へ出すときは `kdp-batch`・`kdp-publish` が R2 から `~/Downloads` へ置き、終わったら消す
- 作り直した版は `npm run sync-kindle-dist` が R2 へ上げる。手元は毎日の掃除（disk-hygiene の `kindle-dist-cache`）が、R2 と同じか古いものを 3 日で消す。R2 に上がっていない手元の版は消さずに WARN を出す
- 手元と R2 のずれ（向きつき）は `npm run check-kindle-dist-r2`。まとめて手元に要るとき（CI の check-kindle-epub-leak など）は `npm run asset-hydrate -- --group kindle-dist`（手元が古ければ `--force` で R2 の版に置き換える）

- `<id>.epub` … 入稿用 EPUB（build-pe1-kindle / build-essay-kindle の出力）
- `<id>.jpg`  … 表紙 1600×2560（`kindle-pop-cover --adopt` の出力。`adoptedImage` の無い旧本だけ build-kindle-cover の出力）

## マスター登録簿

全書籍の状態は [`config/products.json`](../../config/products.json) の Kindle の書籍が真実源。
`status` = `ready`（制作完了・提出待ち）/ `in_review`（KDP審査中）/ `live`（公開済）。
提出して ASIN が出たら catalog の `asin` と `status=live` を更新する（Claude に ASIN を渡せば処理）。

A シリーズも 2026-11-20 からここ（`a-0x.epub`・`a-0x.jpg`）に置く（DN-1204。それまでは `scripts/kindle-published/` で Git 追跡していた）。人が読む ASIN の表は 台帳（`config/products.json` の Kindle の catalog）。

## 再生成（spec / theme から決定的に再現できる）

EPUB は B〜G 系の `buildSpec` または A 系の `buildTheme` から再現可能。表紙は、`adoptedImage` のある本は採用済み JPEG と制作記録
（`content/kindle/books/<id>/pop-image.json`）が正本で再生成しない。それ以外の旧本だけ `content/kindle/books/<id>/cover.json`＋背景 `content/kindle/cover-backgrounds/`（Drive vault・Git 管理外） から再現する。A 系は公開済み版を保護するため、ID を明示したときだけ
catalog の配布先（`scripts/kindle-dist/a-0x.*`）へ再生成する。

```bash
npm run sync-kindle-dist              # ready 全冊を再ビルド → kindle-dist/ へ置き、作り直した分を R2 へ上げる
npm run sync-kindle-dist -- e-01 d-01     # 指定 id のみ
npm run sync-kindle-dist -- --no-upload e-01   # 試しに作るだけ（R2 へ上げない）
npm run sync-kindle-dist -- A-00 A-01     # A 系は buildTheme で再生成（公開済み版を上書きするため明示時のみ）
```

## KDP 入稿メモ

各本の入力メモは `npm run gen-kdp-memo <id>` で `.tmp/kdp-memo/KDP入力メモ_<id>.txt` に作る（共通テンプレ・著者=doboku-note で統一・Git に残さない）。
