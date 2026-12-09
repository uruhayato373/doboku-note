# W1：2級を持つ自分が、1級土木を取る意味は？

「資格の入口」型①。6枚のローカル原稿・画像。公開・台帳登録は未実施。

```bash
node scripts/instagram/build-entry-carousel.mjs --input content/sns/instagram/civil-1/keyword-packs/entry-w01-meaning/slides.json
node --test tests/instagram-entry-carousel.test.mjs
```

原稿は `slides.json`。描画器が `carousel/img/00-cover`〜`05-guide` のSVG・PNG各6枚、`carousel/caption.txt`、`story-link.txt` を生成する。captionの置き場はW1見本と同じ `carousel/`。PNGは再生成物で、転送しない。

## 原稿と根拠

制度は国交省の配置資格一覧・監理技術者制度運用マニュアルと全国建設研修センターで照合。比較を土木一式工事・2級の種別「土木」・技士に限定した。下請総額の条件、専任特例を含む資格者証・講習、雇用関係を補足。e-Govの条文本文は取得できず、直接照合は未確認。全文の照合表は `/Users/mini/doboku-note/.tmp/ig-strategy/06-factcheck.md`。

各枚の `source` と `sources[].section` を対応させた。一次情報は名称・版または確認日を記録し、サイト記事は `kind: guide` として「詳しくは」に表示する。問い・行動の提案は編集上の提案であり、効果を実測した主張ではない。合格・昇給・転職成功の保証、架空の体験談、待遇の数値は含めない。

CTA先（ストーリーのリンク）は `content/site/civil-construction-1/guide-engineer-assignment/article.mdx`（監理技術者の配置の話に合わせ 2026-12-09 に market-value から変更）。ストーリーのcampaignは `ig-entry-w01`、contentは `story-w01`。固定CTAは見本に合わせ、6枚目で「1級土木→無料で学ぶ→受験ガイド」と補足する。プロフィールとストーリーの外部実表示は未確認。

確認日：2026-12-09。描画・目視の記録は今回の `06-summary.md`・`06-factcheck.md` を参照。
