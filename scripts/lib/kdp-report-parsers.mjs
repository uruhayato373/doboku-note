/** KDP の月別ロイヤリティは、確定後に KENP 列がページ数から金額へ変わる。 */
export function parseKdpMarketplaces(text) {
  const number = (value) => {
    const cleaned = String(value).replace(/[¥￥,\s]/g, '');
    return /^-?\d+(?:\.\d+)?$/.test(cleaned) ? Number(cleaned) : null;
  };
  let scanned = 0;
  const rows = [];
  for (const line of text.split('\n')) {
    const cells = line.split('\t').map((s) => s.trim());
    const [, marketplace, currency, eb, pb, hc, kenp, total] = cells;
    if (!marketplace || !/^[A-Z]{3}$/.test(currency || '')) continue;
    const amounts = [eb, pb, hc].map(number);
    const pages = String(kenp).match(/^([\d,]+)\s*(?:既読\s*KENP|ページ)$/);
    const kenpRoyalty = pages ? null : number(kenp);
    if (amounts.some((n) => n === null) || (!pages && kenpRoyalty === null)) continue;
    scanned++;
    const row = {
      marketplace, currency, ebook: amounts[0], paperback: amounts[1], hardcover: amounts[2],
      kenpPages: pages ? Number(pages[1].replaceAll(',', '')) : null,
      ...(kenpRoyalty === null ? {} : { kenpRoyalty }),
      ...(number(total) === null ? {} : { royalty: number(total) }),
    };
    if (amounts.some(Boolean) || row.kenpPages || kenpRoyalty || row.royalty) rows.push(row);
  }
  return { scanned, rows };
}

/**
 * 同じ bookId が付いた行を 1 行に合算する（初出順は保つ）。
 * KDP は同一タイトルを 2 行に分けて出すことがある（2026-07/09/10 の e-01・片方は全項目 0）。
 * 読み手（受取額・月次・資格別集計）はみな bookId で絞って royalty を足すだけなので、合算しても合計は変わらず、
 * bookId の重複（kdp-report-freshness の FAIL）だけが消える。bookId が null の他サイトの本は、別の本かもしれないので合算しない。
 */
export function mergeKdpBookRows(books) {
  const merged = [];
  const byId = new Map();
  for (const book of books) {
    const first = book.bookId ? byId.get(book.bookId) : null;
    if (!first) {
      const row = { ...book };
      merged.push(row);
      if (book.bookId) byId.set(book.bookId, row);
      continue;
    }
    for (const key of ['ebook', 'print', 'kenp', 'royalty']) first[key] += book[key];
  }
  return merged;
}

/** 母数は対象月に公開済みの当サイト書籍。共有口座の他書籍と停止済み書籍を分ける。 */
export function kdpScope(books, accountBookCount, expectedIds) {
  const found = new Set(books.map((book) => book.bookId).filter(Boolean));
  const expected = new Set(expectedIds);
  return {
    accountBookCount, accountRows: books.length,
    externalRows: books.filter((book) => !book.bookId).length,
    expectedDobokuBooks: expected.size,
    matchedDobokuBooks: [...expected].filter((id) => found.has(id)).length,
    missingDobokuBookIds: [...expected].filter((id) => !found.has(id)),
    dobokuRoyalty: books.filter((book) => expected.has(book.bookId)).reduce((sum, book) => sum + book.royalty, 0),
  };
}

/** KENP専用画面の集計表示と全書籍合計が一致する場合だけ既読数を確定する。 */
export function parseKdpKenpTotal(text, bookCount) {
  const lines = text.split('\n').map((s) => s.trim()).filter(Boolean);
  const countsAfter = (label) => lines.flatMap((line, i) => label.test(line) && /^[\d,]+$/.test(lines[i + 1] || '') ? [Number(lines[i + 1].replaceAll(',', ''))] : []);
  const summaries = countsAfter(/^既読ページ数$/);
  const totals = countsAfter(new RegExp(`^${bookCount}\\s*冊の本すべて$`));
  const values = [...summaries, ...totals];
  if (!summaries.length || !totals.length || new Set(values).size !== 1) throw new Error('KENP集計と全書籍合計を照合できない');
  return values[0];
}
