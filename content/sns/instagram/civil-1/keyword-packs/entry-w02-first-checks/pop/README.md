# W2 POP版

W1採用版に合わせたPOP表紙＋装飾なしの本文5枚（1080×1350）と、28秒・30fps・無音リール（1080×1920）。未公開。新規表紙の運営者個別承認は未確認。

表紙はCodex内蔵ImageGenで1回生成し採用。生成前に描く5行を原稿と照合し、生成直後の4:5検査も合格。原本1122×1402の幅差0.4pxはW1同様に丸めとして許容し、全体を1080×1350へ縮小した。原本はcover/内に保持。人物ポーズ：片手に無地のクリップボードを持ち、もう片方の手の人差し指でボードを確認する。

受ける年度・自分の区分・第一次と第二次の区別・申込と試験の区別・未公表は未確認・必要時間を断定しない条件を保持。 出典全文とcaptionは既存原稿を保持。コピー・全文プロンプト・参照SHA・原本と出力SHA・検査結果はpop-image.json。

本文は31/31枠・40行、リールは移動両端50/50枠・66行で、はみ出し0。焼付文字は目視対象。テスト15/15合格。PNG6枚と表紙原本を原寸・幅360pxで目視し、リールは全840フレームをデコード、毎秒0〜27秒の28コマを目視した。

リールは表紙3秒→3枚目7秒→4枚目8秒→5枚目4秒→6枚目6秒。本文の最初0.4秒だけ水平移動する。字幕・音声は追加しない。再描画はリポジトリルートから実行する。

```bash
node scripts/instagram/build-entry-carousel.mjs --input content/sns/instagram/civil-1/keyword-packs/entry-w02-first-checks/pop/slides.json --reel content/sns/instagram/civil-1/keyword-packs/entry-w02-first-checks/pop/reel/storyboard.json
node --test tests/instagram-entry-carousel.test.mjs
```

一覧は指定の09-covers-sheet.pngと09-bodies-sheet.png、検査ログと毎秒シートは .tmp/entry-pop/09/。PNG・MP4・画像埋込SVGは.gitignoreでGit外。Drive転送・台帳更新・公開・ログイン・git操作は未実施。実アプリのUI・圧縮後表示・視聴者の読了時間は未確認。
