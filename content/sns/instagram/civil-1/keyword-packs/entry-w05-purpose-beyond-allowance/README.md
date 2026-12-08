# W5：1級を取る目的を、資格手当以外でも言える？

「資格の入口」型①。6枚のローカル原稿・画像。公開・台帳登録は未実施。

```bash
node scripts/instagram/build-entry-carousel.mjs --input content/sns/instagram/civil-1/keyword-packs/entry-w05-purpose-beyond-allowance/slides.json
node --test tests/instagram-entry-carousel.test.mjs
```

原稿は `slides.json`。描画器が `carousel/img/00-cover`〜`05-guide` のSVG・PNG各6枚、`carousel/caption.txt`、`story-link.txt` を生成する。captionの置き場はW1見本と同じ `carousel/`。PNGは再生成物で、転送しない。

## 原稿と根拠

2・3枚目の職務と資格は国交省資料、講習等はマニュアル「四」。1・4・5枚目はcareer-pathの「資格を増やしても変わらないこと」「次のステップ」を判断の問いに編集。市場価値記事の年収・経審点数・転職効果は転記しない。

各枚の `source` と `sources[].section` を対応させた。一次情報は名称・版または確認日を記録し、サイト記事は `kind: guide` として「詳しくは」に表示する。問い・行動の提案は編集上の提案であり、効果を実測した主張ではない。合格・昇給・転職成功の保証、架空の体験談、待遇の数値は含めない。

CTA先は `content/site/civil-construction-1/guide-market-value/article.mdx`。ストーリーのcampaignは `ig-entry-w05`、contentは `story-w05`。固定CTAは見本に合わせ、6枚目で「1級土木→無料で学ぶ→受験ガイド」と補足する。プロフィールとストーリーの外部実表示は未確認。

確認日：2026-12-09。描画・目視の記録は今回の `06-summary.md`・`06-factcheck.md` を参照。
