/**
 * standards-revision-materials.mjs — 改定で読み直す記事から、図・note の原稿・PDF・販売中の商品へ逆引きする純関数。
 * 結び付きは次の 2 つだけを拾い、題材が似ているという理由では結ばない。
 *   条番号: 原稿に「共通仕様書」と条番号が同じ行で書かれている ／ リンク: 影響を受ける記事・条へのリンクがある
 */

/** 記事の中で、参照の行を含む見出しの範囲にある図（設問・節の単位）。無ければ空 */
export function figuresNear(mdx, line) {
  const lines = mdx.split('\n');
  const isHeading = (x) => /^## /u.test(x);
  let start = line - 1;
  while (start > 0 && !isHeading(lines[start])) start -= 1;
  let end = line;
  while (end < lines.length && !isHeading(lines[end])) end += 1;
  return [...new Set(lines.slice(start, end).join('\n').match(/[\w./-]+\.(?:svg|png|webp)/gu) ?? [])];
}

/**
 * 原稿 1 本が影響を受けるか。
 * @param {string} text
 * @param {{ articles: Set<string>, pages: Set<string> }} affected articles は変わった条の番号、pages は読み直す記事の公開パス
 */
export function manuscriptImpact(text, { articles, pages }) {
  const reasons = [];
  text.split('\n').forEach((row, index) => {
    if (/仕様書/u.test(row)) {
      for (const number of new Set(row.match(/(?<![\d-])\d+-\d+-\d+-\d+(?![\d-])/gu) ?? [])) if (articles.has(number)) reasons.push({ line: index + 1, reason: `条 ${number} を書いている` });
    }
    for (const path of new Set(row.match(/\/(?:exam|practice|standards|laws|topics)\/[\w/-]+/gu) ?? [])) if (pages.has(path)) reasons.push({ line: index + 1, reason: `読み直す記事 ${path} へリンクしている` });
  });
  return reasons;
}

/** 原稿を直接・まとめ商品ごしに収録する商品。products.json の members / includes から引く */
export function productsContaining(files, products) {
  const hit = new Set(products.filter((p) => p.members?.some((m) => files.has(m))).map((p) => p.id));
  for (let size = -1; size !== hit.size;) {
    size = hit.size;
    for (const p of products) if (p.includes?.some((id) => hit.has(id))) hit.add(p.id);
  }
  return products.filter((p) => hit.has(p.id));
}
