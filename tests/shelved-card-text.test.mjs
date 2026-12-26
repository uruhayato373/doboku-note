// O4: 取り下げた商品のカードは画面に出ない（getMagazine が null）。前後の文・見出し・details だけが残ると行き先の無い案内になる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { productStateOf } from '../src/lib/product-availability.mjs';

const CARD = /^<MagazineCard\b[^\n]*?\bid="([^"]+)"[^\n]*\/>$/;
const POINTER = /こちら|(?:下|次|以下)の(?:教材|カード|商品|パック)|パックを見る|対応します|にまとめて(?:いる|います)|収録対象|答案集|組合せ大全/;
const BELOW = /(?:下|以下)の(?:教材|カード|商品|パック)/;
// 商品名を本文で挙げる言い方。その商品が画面に出ない間は、同じ資格の記事に書かない
const NAMES = {
  'civil-1-combo-essay': /組合せ大全|全組合せ網羅/,
  'civil-1-pastexam-essay': /過去問模範答案集/,
};

// リンク先を持つ文はそのリンクを案内しているので除く
const withoutLinked = (block) => block.split('。').filter((s) => !s.includes('](')).join('。');

/** @returns {string[]} 画面に出ないカードの周りに残った案内 */
export function findOrphans(source, isHidden) {
  const lines = source.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').split('\n');
  const idOf = (line) => CARD.exec(line.trim())?.[1];
  const hiddenLine = (line) => { const id = idOf(line); return id !== undefined && isHidden(id); };
  const visibleLine = (line) => { const id = idOf(line); return id !== undefined && !isHidden(id); };
  const found = [];
  const blocks = lines.join('\n').split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);

  blocks.forEach((block, i) => {
    if (!hiddenLine(block)) return;
    let j = i - 1;
    while (j >= 0 && hiddenLine(blocks[j])) j -= 1;
    if (j >= 0 && !visibleLine(blocks[j]) && POINTER.test(withoutLinked(blocks[j]))) found.push(`直前の文がカードを指している: ${blocks[j].slice(0, 60)}`);
  });

  const headings = lines.flatMap((line, i) => { const m = /^(#{2,6}) /.exec(line); return m ? [{ i, level: m[1].length }] : []; });
  headings.forEach(({ i, level }, k) => {
    const end = headings.slice(k + 1).find((h) => h.level <= level)?.i ?? lines.length;
    const body = lines.slice(i + 1, end);
    const next = headings[k + 1]?.i ?? lines.length;
    const own = lines.slice(i + 1, next);
    if (own.some((l) => BELOW.test(l)) && !own.some(visibleLine)) found.push(`「下の教材」の先にカードが無い: ${lines[i]}`);
    if (!body.some(hiddenLine) || body.some(visibleLine)) return;
    const text = body.filter((l) => !hiddenLine(l) && !/^(#{2,6} |<\/?details>|<summary>|---)/.test(l)).join('').trim();
    if (!text || (level >= 3 && text.length < 200)) found.push(`見出しの中身がカードだけ: ${lines[i]}`);
  });

  for (const [, inner] of lines.join('\n').matchAll(/<details>([\s\S]*?)<\/details>/g)) {
    const rest = inner.split('\n').filter((l) => !hiddenLine(l)).join('\n').replace(/<summary>[\s\S]*?<\/summary>/, '').trim();
    if (inner.split('\n').some(hiddenLine) && !rest) found.push('開くと空の details');
  }
  return found;
}

const products = new Map(JSON.parse(readFileSync('config/products.json', 'utf8')).products.map((p) => [p.id, p]));
const isHidden = (id) => productStateOf(products.get(id)) !== 'available';

test('O4: 画面に出ないカードの周りに案内が残っていない（全記事）', () => {
  const files = readdirSync('content/site', { recursive: true }).filter((f) => String(f).endsWith('article.mdx')).map(String);
  assert.ok(files.length > 100, `検査した記事が少なすぎる: ${files.length}`);
  let cards = 0;
  const bad = [];
  for (const file of files) {
    const source = readFileSync(join('content/site', file), 'utf8');
    for (const line of source.split('\n')) {
      const id = CARD.exec(line.trim())?.[1];
      if (id === undefined) continue;
      cards += 1;
      assert.ok(products.has(id), `${file}: 台帳に無い商品 ${id}`);
    }
    bad.push(...findOrphans(source, isHidden).map((m) => `${file}: ${m}`));
    for (const [id, name] of Object.entries(NAMES)) {
      if (isHidden(id) && file.startsWith(`${products.get(id).qualification}/`) && name.test(source)) bad.push(`${file}: 画面に出ない商品 ${id} を本文で案内している`);
    }
  }
  assert.ok(cards > 100, `検査したカードが少なすぎる: ${cards}`);
  assert.deepEqual(bad, []);
});

test('O4: 残った案内の型を検出し、販売中のカードには反応しない', () => {
  const card = '<MagazineCard id="x" utmContent="t" />';
  const hidden = () => true;
  const onSale = () => false;
  const samples = [
    `## A\n\n本文。分析はこちら。\n\n${card}`,
    `## A\n\n本文です。\n\n### 記入例\n\n部門別の記入例です。\n\n${card}`,
    `## A\n\n本文です。\n\n<details>\n<summary>一覧を見る</summary>\n\n${card}\n\n</details>`,
    `## A\n\n続きは下の教材で。\n\n本文です。\n\n${card}`,
  ];
  for (const sample of samples) {
    assert.ok(findOrphans(sample, hidden).length > 0, sample);
    assert.deepEqual(findOrphans(sample, onSale), [], sample);
  }
});
