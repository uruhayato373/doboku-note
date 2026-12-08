# W1 POP試作

6枚のカルーセル（1080×1350）と、無音リール（1080×1920・30fps・28秒）。未公開のローカル試作。

原稿は `../slides.json` と `../carousel/caption.txt` の確認済み内容のみ。制作コピーは `slides.json`、動画の順序・秒数は `reel/storyboard.json`。キャプション本文は元原稿を保持し、`carousel/caption.txt` に全文・出典を出力する。外部の制度情報や待遇数値は追加していない。

本文文字数（title/body/note、出典・固定ラベルを除く）は526→313字、現行の59.5%。各枚は56→35、96→60、101→52、104→77、91→38、78→51字。4枚目は資格者証・講習・有効期間・雇用関係と非保証の説明を優先し、削減率を抑えた。

リールは冒頭の問い3秒→役割7秒→配置条件8秒→勤務先で確認4秒→保存・無料ガイド6秒。冒頭0秒で問いを全表示。各場面の最初0.4秒だけ文字・図を36pxから0pxへ移動し、残りは静止する。金額基準の説明はカルーセルとキャプションに残す。

## 素材・権利・保存

- 合成した人物は運営者承認済みの自社AIキャラクター `content/sns/_assets/character/thinking.png`。既存 `renderCharacterFrame` の確認済みbust領域を利用し、原本SHA照合・縮小のみ。顔・ポーズの再生成、原本への上書きなし。
- 意匠参照は `data/coconala/thumb-approved.json` の `coconala-tensaku-set`。Drive vault `制作物/ココナラ/pop-20260927/thumb-tensaku-set.png` を目視した。商品コピー・肩書き・商品画像そのものは転載していない。
- 背景・矢印・チェック・保存アイコンは今回のSVG自作図形。画像生成は使用していない。第三者の写真・イラスト・音源は使用していない。権利を確認できた手元音源を採用していないため、BGM・効果音・読み上げはなく音声トラックもない。
- 参照と出力のSHAは `pop-image.json`。PNGは既存のルート除外、MP4と人物埋込SVGはこのフォルダの `.gitignore` で除外。7バイナリ全件を除外ルールに照合した（gitコマンド不使用）。
- Driveの既存保存区分はPNG=`ig-rendered-image`、MP4=`sns-archived-media`。今回はローカル作業セットとして保持し、転送・台帳変更は実施していない。

## 再生成

リポジトリルートで実行。承認人物素材、Node依存、和文システムフォント、ffmpeg/ffprobeが必要。

```bash
node scripts/instagram/build-entry-carousel.mjs --input content/sns/instagram/civil-1/keyword-packs/entry-w01-meaning/pop/slides.json --reel content/sns/instagram/civil-1/keyword-packs/entry-w01-meaning/pop/reel/storyboard.json
node --test tests/instagram-entry-carousel.test.mjs
```

現行描画器に `layout: pop` と `--reel` を追加。型①の6枚専用。旧レイアウトは従来どおり。既存 `figure-reel-create` と動画パック用リールは音声合成を前提とするため、共通PNG描画・文字境界検査を使い、ffmpegのローカル無音合成を同じ入口へ追加した。

動画中間物は `.tmp/entry-pop/ig-entry-w01/`。concatは最後の画像も再指定し、最終場面のdurationを確定する。ffprobeで期待尺との誤差0.05秒以内・寸法・動画1トラックのみを検査し、不一致なら停止する。

## 確認

- はみ出し：カルーセル54/54テキスト枠・67行、動画の移動両端80/80枠・102行、不合格0。長文を拒否する回帰を含むテスト9/9合格。
- PNG6/6枚を個別に原寸表示、一覧を幅360px/枚で確認。本文・条件・出典・確認日・人物・CTAの文字切れなし。
- 動画全840フレームをデコードし、28.000秒・1080×1920・30fps・音声なしを確認。毎秒0〜27秒の28コマと登場中・最終フレームを目視。本文の静止時間は役割6.6秒・条件7.6秒・行動3.6秒、最終CTA5.6秒（登場を含め6秒）。
- 確認シート：`/Users/mini/doboku-note/.tmp/ig-strategy/07-carousel-sheet.png` と `07-reel-sheet.png`。検査ログは `.tmp/entry-pop/`。
- 未確認：実Instagramアプリの操作UI重なり・圧縮後の見え方・視聴者による読了時間・運営者の意匠採用判断。公開・ログイン・git操作はしていない。
