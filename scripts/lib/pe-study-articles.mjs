/**
 * pe-study-articles.mjs — 技術士 建設部門の収録記事を、年度・本試験か予想か・区分（必須I／II-1／II-2／III）へ分ける純関数。
 * 分類は note の題名だけで行い、読み取れない項目は null にする（推測で埋めない）。練習帳は年度の解答ではないので kind を workbook に分ける。使うのは build-pe-study-articles.mjs とテスト。
 */

/** 題名 → { year, kind, section, theme? } */
export function classifyPeArticle(title) {
  const t = String(title ?? '').normalize('NFC');
  const y = t.match(/(?:^|[^A-Za-z0-9])R0?(\d{1,2})(予想)?/u);
  const elective = t.match(/選択科目\s*(II-1|II-2|III)(?![I])/u);
  const section = /必須科目\s*I(?![IV])/u.test(t) ? 'I' : elective?.[1] ?? null;
  const theme = t.match(/予想([①-⑳])\s*([^（(]+)/u);
  return {
    year: y ? 'r' + y[1].padStart(2, '0') : null,
    kind: /練習帳/u.test(t) ? 'workbook' : y ? (y[2] ? 'yosou' : 'past') : null,
    section,
    ...(theme ? { theme: `${theme[1]}${theme[2].trim()}` } : {}),
  };
}

/** 収録（members）に出てくる全記事の表。販売先の note キーが引けない記事は missing に返す */
export function collectPeArticles({ products, published, magazines }, classify = classifyPeArticle) {
  const byPath = new Map(published.map((x) => [x.path, x]));
  const byKey = new Map(magazines.flatMap((m) => (m.notes ?? []).map((n) => [n.key, n])));
  const refs = [...new Set(products.filter((p) => p.channel === 'note' && p.id.startsWith('pe-construction-')).flatMap((p) => p.members ?? []))].sort();
  const articles = {};
  const missing = [];
  for (const ref of refs) {
    const id = ref.startsWith('note:') ? ref.slice(5) : byPath.get(ref)?.noteId;
    const title = byPath.get(ref)?.title ?? byKey.get(id)?.name;
    if (!id || !title) { missing.push(ref); continue; }
    articles[ref] = { id, ...classify(title) };
  }
  return { articles, missing };
}
