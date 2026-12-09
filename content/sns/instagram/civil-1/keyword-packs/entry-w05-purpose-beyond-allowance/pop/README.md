# W5 POP版

W1採用版に合わせたPOP表紙＋装飾なしの本文5枚（1080×1350）と、28秒・30fps・無音リール（1080×1920）。未公開。新規表紙の運営者個別承認は未確認。

表紙はCodex内蔵ImageGenで1回生成し採用。生成前に描く5行を原稿と照合し、生成直後の4:5検査も合格。原本1122×1402の幅差0.4pxはW1同様に丸めとして許容し、全体を1080×1350へ縮小した。原本はcover/内に保持。人物ポーズ：片手を胸にそっと当て、自分の目的を考える。反対の腕は自然に下ろす。

土木一式・技士・専任特例・資格者証と講習・有効期間・雇用関係・会社と工事の条件・手当と昇給の非保証を保持。 出典全文とcaptionは既存原稿を保持。コピー・全文プロンプト・参照SHA・原本と出力SHA・検査結果はpop-image.json。

本文は31/31枠・41行、リールは移動両端50/50枠・66行で、はみ出し0。焼付文字は目視対象。テスト15/15合格。PNG6枚と表紙原本を原寸・幅360pxで目視し、リールは全840フレームをデコード、毎秒0〜27秒の28コマを目視した。

リールは表紙3秒→3枚目7秒→4枚目8秒→5枚目4秒→6枚目6秒。本文の最初0.4秒だけ水平移動する。字幕・音声は追加しない。再描画はリポジトリルートから実行する。

```bash
node scripts/instagram/build-entry-carousel.mjs --input content/sns/instagram/civil-1/keyword-packs/entry-w05-purpose-beyond-allowance/pop/slides.json --reel content/sns/instagram/civil-1/keyword-packs/entry-w05-purpose-beyond-allowance/pop/reel/storyboard.json
node --test tests/instagram-entry-carousel.test.mjs
```

一覧は指定の09-covers-sheet.pngと09-bodies-sheet.png、検査ログと毎秒シートは .tmp/entry-pop/09/。PNG・MP4・画像埋込SVGは.gitignoreでGit外。Drive転送・台帳更新・公開・ログイン・git操作は未実施。実アプリのUI・圧縮後表示・視聴者の読了時間は未確認。
