// サイトの本文・画面に直書きした note・ココナラのリンクが、販売終了・取り下げの商品を指していないこと（O4）。
// 切れた案内は読者の行き止まりになる。落ちたらリンクを消すか、同じ中身の販売中の商品か無料の解説へ差し替える。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { productStateOf } from '../src/lib/product-availability.mjs';

const keyOf = (url) => url?.match(/\/(?:n|m)\/([nm][0-9a-f]+)/u)?.[1] ?? url?.match(/coconala\.com\/services\/(\d+)/u)?.[1];
const LINK = /https:\/\/(?:note\.com\/dobokunote\/(?:n|m)\/[nm][0-9a-f]+|coconala\.com\/services\/\d+)/gu;
const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const file = path.join(dir, e.name);
  return e.isDirectory() ? files(file) : /\.(mdx|tsx)$/u.test(e.name) ? [file] : [];
});

test('直書きの商品リンクは、販売終了の商品を指さない', () => {
  const byKey = new Map();
  for (const p of JSON.parse(readFileSync('config/products.json', 'utf8')).products) {
    const key = keyOf(p.catalog.noteUrl) ?? keyOf(p.catalog.serviceUrl);
    if (key) byKey.set(key, [...(byKey.get(key) ?? []), p]);
  }
  let checked = 0;
  const closed = [];
  for (const file of ['content/site', 'src/app', 'src/components'].flatMap(files)) {
    for (const [url] of readFileSync(file, 'utf8').matchAll(LINK)) {
      const products = byKey.get(keyOf(url));
      if (!products) continue; // 無料記事は商品の台帳に無い
      checked += 1;
      if (products.every((p) => productStateOf(p) === 'ended')) closed.push(`${file}: ${url}`);
    }
  }
  console.log(`[closed-product-links] 商品の直書きリンク ${checked} 件を検査・終了 ${closed.length} 件`);
  assert.ok(checked > 0, '1 件も検査していない');
  assert.deepEqual(closed, []);
});
