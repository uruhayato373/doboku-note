/**
 * monetization-uncovered.mjs — 収益カバレッジ（report-monetization-coverage）で記事・資格トップへ照合できなかった URL を、
 * なぜ対象外かで分ける純関数（DN-1519）。対象外を「導線ゼロ」と読むと、基準書や一覧ページが毎週の要対応に見えてしまう。
 *
 * 基準書は発行元・文書・章・読む意図で分ける。過去問の設問へ結べるのは、条文と設問を原典で照合した組
 * （config/standards-exam-links.json）がある章だけ。照合していない章は「候補なし」ではなく「判定不能」とする。
 */

export const UNCOVERED_KINDS = {
  'standards-linked': '基準書: 照合済みの過去問へ結べる章',
  'standards-candidate': '基準書: 国交省版の同じ章に照合済みの設問がある（条文の一致を確かめれば演習候補）',
  'standards-lookup': '基準書: 現場で値・様式を引く章（演習の案内は不要）',
  'standards-entry': '基準書: 発行元・文書の入口（原典と章へ進ませる）',
  'standards-unknown': '基準書: 条文と設問の対応が未照合（判定不能）',
  tool: '計算ツール・演習アプリ',
  listing: '一覧・検索・テーマの入口',
  site: '運営者情報・問い合わせなど',
  'unlisted-article': '収益カバレッジの集計から外している資格の記事',
  'old-url': '旧 URL・以前の形の URL',
  'broken-url': '途中で切れた・文章が混ざった URL',
  unknown: '判定不能（公開中のページと照合できない）',
};

/** 値・様式・図を引くための文書。条文の正誤を問う過去問の根拠にはならない */
const LOOKUP_DOCUMENTS = /^(?:hikkei|reference|manual|appendix|sekou-kanri-kijun|management-manual)/;
const LISTINGS = new Set(['/search', '/exam', '/practice', '/tools', '/topics', '/laws', '/standards', '/links', '/sitemap-keywords', '/standards/data']);
const SITE = new Set(['/about', '/contact', '/privacy', '/terms', '/mail']);

/**
 * @param {string} page GA4 のパス
 * @param {{ linkedChapters: Set<string>, unlistedCategories?: Set<string> }} context linkedChapters は国交省の共通仕様書で設問と照合済みの章（'3-2'）
 */
export function classifyUncovered(page, { linkedChapters, unlistedCategories = new Set() }) {
  const parts = page.split('/').slice(1);
  if (/%[EF][0-9A-F]/i.test(page) || /-$/.test(page)) return { page, kind: 'broken-url' };
  if (LISTINGS.has(page)) return { page, kind: 'listing' };
  if (SITE.has(page)) return { page, kind: 'site' };
  if (parts[0] === 'standards') {
    const [, agency, document, ...rest] = parts;
    const chapter = rest.find((x) => /^\d+-\d+/.test(x))?.match(/^\d+-\d+/)[0] ?? null;
    const at = { page, agency, document: document ?? null, chapter };
    if (!document || !rest.length) return { ...at, kind: 'standards-entry' };
    if (LOOKUP_DOCUMENTS.test(document)) return { ...at, kind: 'standards-lookup' };
    if (document === 'common' && chapter && linkedChapters.has(chapter)) return { ...at, kind: agency === 'mlit' ? 'standards-linked' : 'standards-candidate' };
    return { ...at, kind: 'standards-unknown' };
  }
  if (parts[0] === 'tools') return { page, kind: 'tool' };
  if (parts[0] === 'topics' && parts.length === 2) return { page, kind: 'listing' };
  if (parts[0] === 'docs' || /^\d{4}$/.test(parts[0])) return { page, kind: 'old-url' };
  if (parts[0] === 'exam' && unlistedCategories.has(parts[1]) && parts.length > 2) return { page, kind: 'unlisted-article' };
  return { page, kind: 'unknown' };
}

/** 種類ごとの URL 数・利用者数・例。URL 数の和が入力と合わなければ例外（数え落としを隠さない） */
export function summarizeUncovered(pages, traffic, context) {
  const rows = pages.map((page) => ({ ...classifyUncovered(page, context), users: traffic.get(page)?.users ?? 0 }));
  const kinds = Object.entries(UNCOVERED_KINDS).map(([kind, reason]) => {
    const hit = rows.filter((r) => r.kind === kind).sort((a, b) => b.users - a.users);
    return { kind, reason, urls: hit.length, topPages: hit.slice(0, 5).map(({ page, users }) => ({ page, users })) };
  });
  const total = kinds.reduce((n, k) => n + k.urls, 0);
  if (total !== pages.length) throw new Error(`対象外 URL の内訳 ${total} が入力 ${pages.length} と合わない`);
  return { kinds, standards: rows.filter((r) => r.kind.startsWith('standards-')).length, rows };
}
