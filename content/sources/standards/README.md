# content/sources/standards/ — 公的基準のページ画像・ページテキスト

国交省の土木工事共通仕様書などを、原本 PDF から「1 ページ = 1 画像 + 1 テキスト」へ展開したもの。

## なぜページ単位に割るか

章記事（`content/site/standards-articles/`）の本文は `part-NN.md`（50 ページ束）までしかページ情報を持たず、「この記述は原本の何ページか」を機械で言えなかった。ページ単位に割ってはじめて次の 3 つが成立する。

1. **出典ページの明示**。記事の記述を原本のページ番号で裏付けられる
2. **読み取りの再現性**。同じページ画像から何度でも読み直せる。読み間違いを後から検証できる
3. **図クロップの原寸確保**。270dpi の原寸から切り出せる

## 構成

```
リポジトリ側（git 追跡・provenance だけ）
content/sources/standards/
├── README.md
└── {agencyId}/{documentId}/manifest.json   # catalog.json と同じ ID 体系（例 tohoku/common）

Google Drive vault 側（実体・原本 PDF の隣）
マイドライブ/doboku-note/原資料PDF/共通仕様書/{整備局}/
├── common__xxx.pdf                          # 原本
└── common__xxx/                             # 原本と同名のフォルダ
    ├── pages/p0001.jpg …
    └── text/p0001.txt …
```

実体をリポジトリに置かないのは置き場ルール（`asset-storage-policy.md` §1）による。この画像を読むのは人と手元のスクリプトだけで、サイトも CI も読まない。人が使うものは Google Drive に、原本 PDF と並べて置く。台帳は `.claude/state/assets/drive-manifest.json`。

`agencyId` / `documentId` は `content/site/standards-library/catalog.json` の値をそのまま使う。章記事・カタログ・ページ画像が同じキーで引けるようにするため、独自の命名を作らない。

## manifest.json が持つもの

| キー | 中身 |
|---|---|
| `sourceSha256` | 原本 PDF のハッシュ。catalog と一致しなければ別の原本を写している |
| `sourceFile` | Drive vault 内の相対パス |
| `render` | 描画条件（pdftoppm / 270dpi / JPEG q85） |
| `parts` | catalog の part とページ範囲。章記事との突き合わせ用 |
| `pageEntries` | 各ページの画像パス・バイト数・sha256・テキスト文字数・**版面ページ番号**・**section** |
| `printedPage` | 本文開始 PDF ページ・版面番号を拾えた枚数・一意に指せない件数 |

原本の同定はファイル名ではなく **sha256** で行う。Drive 側のファイル名は整理で変わりうるがハッシュは変わらないため。

## 出典は「section + 版面ページ番号」で指す

PDF の通しページ番号（p0120）と、版面に刷られたページ番号（1-42）は一致しない。原本を引くとき人が使うのは後者なので、両方を持たせている。

ただし版面番号だけでは足りない。この共通仕様書は目次が 1-1 から 1-77 まで進んだあと、本文が再び 1-1 から始まる。同じ「1-42」が目次と本文に 1 つずつ存在する。そこで各ページに `section`（`front` = 目次・前付け / `body` = 本文）を持たせ、**section と版面ページ番号の組で一意**にしている。

```
PDF p0050 = front 版面 1-49
PDF p0079 = body  版面 1-1     ← ここから本文。番号が巻き戻る
PDF p0120 = body  版面 1-42
```

境界は「同じ編の中で番号が減った最初の地点」で機械判定する。北海道開発局版のように目次が無番号で巻き戻りが起きない文書は、全ページを `body` として扱う。

`check-standards-page-images` は section と版面番号の組の重複を FAIL にする。一意に指せない状態を緑にしないため。版面番号を 1 件も拾えないことを FAIL にするのは共通仕様書（role=common）だけ。companion は番号の形が文書ごとに違うので、拾えた文書の数を表示するにとどめる。

## 生成と取り戻し

```bash
npm run build-standards-page-images              # role=common を全整備局（既定）。vault へ直接書き、台帳へ登録する
npm run build-standards-page-images -- --role all # companion も含む（2026-10-18 に 61 文書を生成・okinawa/hikkei-11 は kyushu/road-safety の alias・mlit/sekou-kanri-kijun は 2026-10-19 に原本 PDF を掲載ページから取得し catalog の SHA-256 と照合して Drive の 国土交通省/ に置き生成）
npm run check-standards-page-images              # provenance 整合。quality:audit にも同梱
npm run check-drive-vault                        # Drive 台帳と実体の整合
npm run drive-vault-sync -- --pull --path content/sources/standards/tohoku/ --commit   # 手元に作業コピーが要るとき
```

生成には Google ドライブ vault（`原資料PDF/共通仕様書/`）の原本 PDF と poppler（`brew install poppler`）が要る。Drive のマウントは `scripts/lib/drive-vault.mjs` が Mac / Windows / 環境変数 `DOBOKU_DRIVE_VAULT` の順に解決する。

## 沖縄総合事務局について

沖縄の共通仕様書は中国地方整備局版と原本 sha256 が完全一致する。画像は重複生成せず、`okinawa/common/manifest.json` に `sameAs: "chugoku/common"` を持たせて実体は 1 つにしている。catalog.json 側も同じ扱い。

## テキスト層について

対象の PDF はすべて born-digital（スキャンではない）で、PDF 自身がテキスト層を持つ。`text/pNNNN.txt` はそれを `pdftotext -layout` でページ境界ごとに割ったもので、OCR ではない。OCR 由来の読み違いは起きない。ただし PDF 側のフォント対応表が壊れているとテキスト層そのものが化ける。companion では関東の `kanto/manual`（243 ページ中 31 ページ）などに文字化けがあり（2026-10-18 時点の機械判定で 6 文書 51 ページ）、そのページはテキストでなく `pages/` の画像が正になる。OCR が要るのはスキャン教材（`content/sources/textbook/`）の側で、そちらは別のパイプライン（`/pdf-to-mdx --scanned`）が扱う。

## 新しい版を取り込んだとき

年度の改定で章記事を作り直したら、commit する前に次の順で影響を確かめる。

1. `npm run report-standards-revision-impact -- --old HEAD`（取り込みを commit した後は、その前のコミット）で、変わった条と読み直す記事・過去問を出す。exit 1（読めない章・比べた条が 0）は「変更なし」ではない。
2. `npm run check-standards-links` で、リンク切れと、「この条文を使う過去問」の根拠の文言が条から消えた組を見る。
3. 「番号の移動」「削除」は候補なので、原典の新旧を読んで確定する。設問の解説・実務記事・`config/standards-exam-links.json`（`evidence`・`verifiedEdition`）を人が直す。過去問の正答は、改定を理由に書き換えない。
