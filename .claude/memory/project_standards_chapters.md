---
name: project_standards_chapters
description: "公的基準（共通仕様書・地方版・要綱）を章記事とページ画像にする仕組みの判断と罠。canonical は近畿だけ索引、章は柱で切る、E2E はビルド成果物で回す"
metadata:
  type: project
---

URL `/standards/{agency}/{document}/chapters/{編-章}`。逐語ページ `content/site/standards-library/` は不変の照合用、章記事 `content/site/standards-articles/` はそこから生成。設定 `config/standards-structure.json`。件数は台帳とコマンドで見る。

## 判断と制約
- 章は柱（running header）で切る。part（50 ページ束）では切らない（章が分冊をまたぐ）。条番号 `A-B-C-D`（編-章-節-条）と柱の整合が解析の検証になる。
- 同じ共通仕様書を多機関が公開するので索引は近畿だけ（`canonical.commonAgencyId`）。他は `noindex, follow`。
- 要綱の版違いは `editionCanonical`（`src/lib/standards-editions.mjs`）で最新の 1 本だけ索引。版は原本の表紙・告示で確かめる。
- 表は可逆に復元できるものだけ GFM。ほかは原本のページ画像と照合して表 JSON に組み直す（`content/sources/standards/tables/`・`/standards-table-rebuild`）。可逆性検査と空セル禁止が無いと列を静かに取り違える。
- 柱の無い文書は `chapterSource: headings`、要綱・大冊子は `outline`（章の始まりをページ＋行で持つ）。
- 除外は設定の宣言だけでなく実データの検査（柱の出現率・SHA 一致）で守る。沖縄は中国と原本一致の重複。
- 中国地整の訂正・追加表はページ画像から JSON に組み直して章に差し込む（`check-standards-amendments`）。多重集合の照合は順序を見ないので、QA が画像で欄の振り分けを見る。
- 東北の参考資料の公衆災害防止対策要綱は平成5年の旧版。

## 検査
- `check-standard-articles`、描画は `e2e/standards-render.spec.ts`、目視は `/standards-visual-review`（機械の検査が全 PASS でも画面に表の記法や欠けが出た。目視でしか拾えない）。
- `check-standards-library`・`standards-library-mojibake`: ToUnicode の壊れたページは U+FFFD が出ない。判定は「紙面に出る文字の範囲」の外の割合（`scripts/lib/standards-mojibake.mjs`）。直しは Vision OCR を下書きに Writer→QA。
- 原本の同定はファイル名でなく sha256。版面ページは PDF 通しと一致せず、section＋版面ページで一意。

## 章を足すときの罠
- 生成 → `asset-inbox-push --path content/site/standards-articles/ --commit` → CI 取り込み後に develop を取り込み `build-standards-ogp --write-srchash`。
- `build-standard-articles` は chapters/ を作り直すので手元の ogp.png も消える。
- ogp-supply.yml の paths は MDX だけでなく manifest と生成器も見る（抜けると og:image が R2 に無い URL を指す）。

## ページ画像
- `content/sources/standards/{agency}/{document}/` に 1 ページ＝jpg＋txt。実体は Drive vault の原本 PDF の隣、Git は manifest だけ。`build-standards-page-images`／`check-standards-page-images`。[[project_asset_audience_routing]]

## E2E
- ビルド成果物に回す（`npm run serve`・3025）。dev は初回コンパイルで落ち、旧 URL の 301 が効かず必ず 404。baseURL は localhost（この開発機では 127.0.0.1 の一部 chunk が 403）。
- `check-e2e-targets` は build 後に回す。

関連: [[reference_quality_audit_system]]
