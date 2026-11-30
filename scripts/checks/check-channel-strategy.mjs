#!/usr/bin/env node
/**
 * check-channel-strategy.mjs — チャネル設計（config/channel-strategy.json）の価格の写しを、商品の正本（config/products.json）と照合する。
 * channels[].fourP.price と fourC.cost の文の中の金額（¥N と、範囲 ¥N〜M の上端）が、そのチャネルで今売っている・出す予定の商品の
 * 価格のどれかと一致すること。note は公開中の商品と記事の単品価格、Kindle は live・ready・in_review・draft、ココナラは listed・draft。
 * 罠: 落ちたら直すのは台帳の文（価格を変えたのに写しが古い）。休止・退役した商品の価格は集合に入らないので、文に残すと落ちる。
 *     結果は PR の差分だけで決まる（ネットワーク不使用）。判定は scripts/lib/channel-strategy-check.mjs。
 * exit 0＝一致／1＝不一致か検査不成立（照合した金額が 0・実価格を読めないチャネルがある・正本を読めない）
 */
import { readDataset } from '../lib/dataset-io.mjs';
import { datasetPath } from '../lib/datasets.mjs';
import { channelPriceMismatches } from '../lib/channel-strategy-check.mjs';
import { loadProducts } from '../lib/product-registry.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';

const { products, articlePrices, errors } = loadProducts();
if (products.length === 0) {
  console.error(`[check-channel-strategy] 商品の正本を 1 件も読めなかった（検査不成立）${errors.length ? `: ${errors.join(' / ')}` : ''}`);
  process.exitCode = 1;
} else {
  const r = channelPriceMismatches(readDataset(ROOT, 'config.channel-strategy'), { products, articlePrices });
  console.log(`[check-channel-strategy] チャネル ${r.channels} / 照合した金額 ${r.checked} / 不一致 ${r.mismatches.length} 件`);
  for (const m of r.mismatches) console.error(`  ✗ ${m.channel} ${m.field}: ¥${m.yen.toLocaleString('en-US')} の商品が無い（${datasetPath('config.channel-strategy')} の文を今の価格に直す）`);
  if (r.checked === 0) {
    console.error('[check-channel-strategy] 照合した金額が 0 件（検査不成立）');
    process.exitCode = 1;
  } else if (r.noPrices.length) {
    console.error(`[check-channel-strategy] 実価格を 1 件も読めないチャネルがある（検査不成立）: ${r.noPrices.join('・')}`);
    process.exitCode = 1;
  } else if (r.mismatches.length) {
    process.exitCode = 1;
  } else {
    console.log('[check-channel-strategy] ✓ チャネル設計の価格の写しは商品の正本と一致');
  }
}
