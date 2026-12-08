# W6：まず過去問を1問開く。今週の学習を決める

「資格の入口」型⑤。6枚のローカル原稿・画像。公開・台帳登録は未実施。

```bash
node scripts/instagram/build-entry-carousel.mjs --input content/sns/instagram/civil-1/keyword-packs/entry-w06-first-question/slides.json
node --test tests/instagram-entry-carousel.test.mjs
```

原稿は `slides.json`。描画器が `carousel/img/00-cover`〜`05-guide` のSVG・PNG各6枚、`carousel/caption.txt`、`story-link.txt` を生成する。captionの置き場はW1見本と同じ `carousel/`。PNGは再生成物で、転送しない。

## 原稿と根拠

全枚がstudy-plan「学習の全体像」「第一次検定の勉強法」「学習スケジュールの目安（独学）」の範囲。1問は着手の提案で、必要量の統計ではない。ガイド本文の過去問リンク先 `content/site/civil-construction-1/primary-r07-a/article.mdx` も確認対象。

各枚の `source` と `sources[].section` を対応させた。一次情報は名称・版または確認日を記録し、サイト記事は `kind: guide` として「詳しくは」に表示する。問い・行動の提案は編集上の提案であり、効果を実測した主張ではない。合格・昇給・転職成功の保証、架空の体験談、待遇の数値は含めない。

CTA先は `content/site/civil-construction-1/guide-study-plan/article.mdx`。ストーリーのcampaignは `ig-entry-w06`、contentは `story-w06`。固定CTAは見本に合わせ、6枚目で「1級土木→無料で学ぶ→受験ガイド」と補足する。プロフィールとストーリーの外部実表示は未確認。

確認日：2026-12-09。描画・目視の記録は今回の `06-summary.md`・`06-factcheck.md` を参照。
