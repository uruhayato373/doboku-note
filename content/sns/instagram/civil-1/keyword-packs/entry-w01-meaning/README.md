# W1：2級を持つ自分が、1級土木を取る意味は？

「資格の入口」型①のローカル見本。公開・台帳登録は未実施。

```bash
node scripts/instagram/build-entry-carousel.mjs --input content/sns/instagram/civil-1/keyword-packs/entry-w01-meaning/slides.json
node --test tests/instagram-entry-carousel.test.mjs
```

原稿は `slides.json`。出力は `carousel/img/00-cover`〜`05-guide` のSVG・PNG各6枚と `carousel/caption.txt`。`publish-ig-bs` はこのパックを読める。`story-link.txt` は手動の再紹介ストーリー用UTMリンクで、キャプションには入れない。

SVG・JSON・caption・リンクはソース管理対象。PNGは既存の `.gitignore`（`content/sns/instagram/**/*.png`）で除外する再生成物。長期保存先は既存Drive vaultの `ig-rendered-image`。本作業では転送しない。

## 原稿の書き方

`type` は `"1"`（疑問→関係する仕事→資格と役割→変わらないこと→自分への質問→無料ガイド）または `"5"`（着手の迷い→確認対象→確認方法→時間の棚卸し→今週の一歩→無料ガイド）。⑤の中4枚は縦の手順線を付けたレイアウト。6枚固定で、各スライドは次の欄を持つ。

- `title`：最大3行、72px。1枚1論点の見出し。
- `body`：最大4行、44px。表紙は先生の左側なので幅が狭い。
- `note`：最大2行、38px。適用条件や同じ論点の要点。最終枚は1行で、その下に固定CTAを描く。
- `source`：`sources[].id`。出典の短い表示名と `checkedAt` を全枚に表示する。

各行を文字列配列で明示する。幅・高さ・行数はresvgの実描画で検査し、枠外ならexit 1。文字を自動縮小しない。対象数・実検査数・行数を出力する。`caption` は本文のみで、固定CTAと出典一覧は自動付与する。`campaign` は `ig-entry-w01`〜`w06`、`guideUrl` は無料ガイド、`coverPose` は既存の確認済み先生素材（既定thinking）。

Hiragino Sans / Noto Sans CJK JP / Noto Sans JP の日本語システムフォントが必要。PNG化は既存 `svg-to-png.mjs`、配色は `instagram-carousel-tokens.json`、フォント順とフッターは直近の資格別ハイライトに合わせる。別出力先には `--out <pack>` を指定できる。投稿器に余分なPNGが混入する出力先は停止する。

## W1の根拠と確認範囲

原稿の根拠は `sources` の2記事と節名に記録。1・5枚目はcareer-path「次のステップ」、2・3枚目はmarket-value「1級でできること」、4枚目はcareer-path「資格を増やしても変わらないこと」、6枚目は両記事の要約。年収数値・経審の点数・体験談・合格や昇給の保証は採用しない。

3枚目の資格者証・講習への注意はmarket-value「資格ごとの持ち点を読む」の確認項目を残したもの。配置の個別要件を網羅する原稿ではない。`checkedAt` はローカル原稿を読んだ日で、法令の現行性や公式資料の外部照合日ではない。公開前の制度照合と、プロフィールのリンク先に「資格の入口」が表示されるかの実機確認は未実施。
