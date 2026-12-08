# W1 POP試作 v2

先生キャラクター入りのPOP表紙と本文5枚（1080×1350）、同じ表紙から始まる無音リール（1080×1920・30fps・28秒）。未公開。運営者の採用判断は未確認。

表紙はCodex ImageGenで2回生成し、2回目を `cover/cover-pop-20261209-v2.png` に保存。1回目は余白と傾きのため `.rejected.png` として保持。両原本は1122×1402で、4:5からの幅差0.4pxを整数ピクセルの丸めとして記録し、採用PNGは全体を保持して1080×1350へ縮小した。

描く5行は生成前に `slides.json` と機械照合し、生成後に原寸・幅360pxで目視照合。参照したココナラ・noteの採用画像とthinking人物素材のSHA、各回の全文プロンプト、生成実寸、出力SHAは `pop-image.json`。承認原本は上書きしていない。

本文は円・ドット・斜め帯・W1バッジ・アカウント名・チェック・矢印・保存アイコンを削除。見出し・要点・補足・ページ番号を残し、出典と確認日を最下部の1行に統合した。短縮出典は `sources[].footerLabel`、全文は同じ原稿のsourcesとキャプションに残る。

`slides.json` の `coverImage` はパック相対パス・画像SHA・表紙コピーSHAを持つ。描画器は欠落・差し替え・原稿変更・寸法違いを拒否し、表紙PNGをそのままカルーセルへコピーする。リールも同じPNGを全体保持して冒頭3秒に表示。本文のみ最初0.4秒の水平移動を行い、順序と秒数は `reel/storyboard.json` に従う。

再描画はリポジトリルートで実行。採用表紙PNG、Node依存、和文システムフォント、ffmpeg/ffprobeが必要。

```bash
node scripts/instagram/build-entry-carousel.mjs --input content/sns/instagram/civil-1/keyword-packs/entry-w01-meaning/pop/slides.json --reel content/sns/instagram/civil-1/keyword-packs/entry-w01-meaning/pop/reel/storyboard.json
node --test tests/instagram-entry-carousel.test.mjs
```

検査は本文31/31枠・41行、リール移動両端50/50枠・66行で不合格0。焼付文字は境界検査に含めず目視。テスト14/14合格。PNG6/6枚を原寸と幅360pxで確認し、動画全840フレームをデコード、毎秒0〜27秒の28コマを目視した。

確認シートは `/Users/mini/doboku-note/.tmp/ig-strategy/08-carousel-sheet.png` と `08-reel-sheet.png`。検査ログ・一時画像は `.tmp/entry-pop/08/`。

PNGはルートの除外、MP4・人物埋込SVGはこのフォルダの `.gitignore` でGit外。保存区分はPNG=`ig-rendered-image`、MP4=`sns-archived-media`。今回はローカル保持で、Drive転送・台帳更新は未実施。生成原本は同じ画素で再生成できないため削除しない。

実InstagramアプリのUI重なり・圧縮後表示・読了時間は未確認。外部投稿・ログイン・git操作、config・台帳・戦略文書の変更は行っていない。
