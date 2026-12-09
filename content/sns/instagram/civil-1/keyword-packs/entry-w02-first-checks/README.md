# W2：1級を受けたいと思ったら、今週確認する3つのこと

「資格の入口」型⑤。6枚のローカル原稿・画像。公開・台帳登録は未実施。

```bash
node scripts/instagram/build-entry-carousel.mjs --input content/sns/instagram/civil-1/keyword-packs/entry-w02-first-checks/slides.json
node --test tests/instagram-entry-carousel.test.mjs
```

原稿は `slides.json`。描画器が `carousel/img/00-cover`〜`05-guide` のSVG・PNG各6枚、`carousel/caption.txt`、`story-link.txt` を生成する。captionの置き場はW1見本と同じ `carousel/`。PNGは再生成物で、転送しない。

## 原稿と根拠

1・4〜6枚目はstudy-planの学習計画を入口向けの行動提案に編集。2・3枚目は全国建設研修センターの案内項目を確認した。2026-12-09に開いたページは令和8年度。翌年度の試験日・申込期間は推定せず未記載。

各枚の `source` と `sources[].section` を対応させた。一次情報は名称・版または確認日を記録し、サイト記事は `kind: guide` として「詳しくは」に表示する。問い・行動の提案は編集上の提案であり、効果を実測した主張ではない。合格・昇給・転職成功の保証、架空の体験談、待遇の数値は含めない。

CTA先は `content/site/civil-construction-1/guide-study-plan/article.mdx`。ストーリーのcampaignは `ig-entry-w02`、contentは `story-w02`。固定CTAは見本に合わせ、6枚目で「1級土木→無料で学ぶ→受験ガイド」と補足する。プロフィールとストーリーの外部実表示は未確認。

確認日：2026-12-09。描画・目視の記録は今回の `06-summary.md`・`06-factcheck.md` を参照。
