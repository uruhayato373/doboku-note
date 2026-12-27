import { SITE_ORIGIN } from '@/config/site-identity.mjs';
import type { ThumbTile } from '@/lib/thumb-tile';
import { trimExcerpt } from './excerpt';
import { expandAbbreviations } from './query-alias';

/**
 * Pagefind ベースのクライアントサイド検索クライアント
 * ビルド時に生成された /pagefind/ インデックスを動的ロードして全文検索を提供
 */

export interface SearchIndexEntry {
  id: string;
  title: string;
  description: string;
  path: string;
  category: string;
  tags: string[];
  excerpt: string; // HTML (<mark> ハイライト付き)
  /** 記事の意味タイル（年度・用語の節・法令など）。索引を作り直す前の結果には無い */
  tile?: ThumbTile;
}

export interface SearchQuery {
  q: string;
  category?: string;
  tags?: string[];
  page?: number;
  limit?: number;
  sortBy?: "relevance";
}

export interface SearchResult {
  posts: SearchIndexEntry[];
  total: number;
  /** 資格で絞り込む前の件数（0 件のとき、絞り込みを外せば見つかるかを伝える） */
  totalAll: number;
  page: number;
  totalPages: number;
  query: string;
}

type PagefindModule = {
  init(): Promise<void>;
  search(q: string, options?: { filters: { examYear: string } }): Promise<{
    results: Array<{ id: string; data(): Promise<PagefindData> }>;
    unfilteredResultCount: number;
  }>;
};

type PagefindData = {
  url: string;
  excerpt: string;
  meta: { title?: string; image?: string; tile?: string };
  word_count: number;
};

let pf: PagefindModule | null = null;
type PagefindResult = Awaited<ReturnType<PagefindModule['search']>>['results'][number];
// results は Pagefind の検索結果（data() は未取得）。entryAt は取得済みの 1 件ずつの表示データ
let cachedQuery: { q: string; results: Promise<PagefindResult[]>; entryAt: Map<number, Promise<SearchIndexEntry>> } | null = null;

async function getPagefind(): Promise<PagefindModule> {
  if (pf) return pf;
  // 索引はビルド時に作る。開発サーバーでは先に npm run build が要る
  // @ts-expect-error - pagefind runtime is served from /pagefind/ at run time only
  const loaded: PagefindModule = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ "/pagefind/pagefind.js");
  await loaded.init();
  pf = loaded;
  return loaded;
}

function categoryFromPath(path: string): string {
  const exam = path.match(/^\/exam\/([^/]+)/)?.[1];
  if (exam) return exam;
  if (path.startsWith('/practice/')) return 'civil-practice';
  if (path.startsWith('/laws/')) return 'laws';
  if (path.startsWith('/standards/')) return 'reference-materials';
  return "";
}

function stripMark(html: string): string {
  return html.replace(/<\/?mark>/g, "");
}

const TILE_KINDS = new Set<string>(['year', 'compare', 'rate', 'steps', 'calendar', 'law', 'mark'] satisfies ThumbTile['kind'][]);

function toTile(value: string | undefined): ThumbTile | undefined {
  if (!value) return undefined;
  try {
    const tile = JSON.parse(value) as ThumbTile;
    return TILE_KINDS.has(tile?.kind) ? tile : undefined;
  } catch {
    return undefined;
  }
}

function toEntry(data: PagefindData): SearchIndexEntry {
  // 静的出力の .html は検索結果の表示用URLに持ち込まない。
  // 正規URLへ揃えることでdevでの遷移とサムネイル索引の照合も成立する。
  const url = new URL(data.url, SITE_ORIGIN);
  const path = (url.pathname.replace(/\/index\.html$/, '/').replace(/\.html$/, '').replace(/\/$/, '') || '/') + url.hash;
  const tile = toTile(data.meta.tile);
  const excerpt = trimExcerpt(data.excerpt);
  return {
    id: path.replace(/^\//, ""),
    title: data.meta.title ?? "",
    description: stripMark(excerpt),
    path,
    category: categoryFromPath(path),
    tags: [],
    excerpt,
    ...(tile ? { tile } : {}),
  };
}

/** 全角の英数字・記号と余分な空白をそろえ（「ＰＣ」でも「PC」と同じ結果）、「1土木」のような略し方を資格名に直す */
const normalizeQuery = (q: string) => expandAbbreviations(q.normalize("NFKC").replace(/\s+/gu, " ").trim());

/** 本文中で別年度を参照する教材より、指定された年度の過去問を先に出す。
 * 索引の ID で並べ替えてからページを切り出し、本文の取得は表示分に限る。 */
export async function rankedResults(engine: Pick<PagefindModule, 'search'>, q: string) {
  const { results } = await engine.search(q);
  const years = q.match(/(?:令和|平成)(?:元|[0-9]{1,2})年度/gu);
  if (!q.includes('過去問') || years?.length !== 1 || !results.length) return results;
  const matching = await engine.search(q, { filters: { examYear: years[0]! } });
  const ids = new Set(matching.results.map((r) => r.id));
  return [...results].sort((a, b) => Number(ids.has(b.id)) - Number(ids.has(a.id)));
}

export async function search(query: SearchQuery): Promise<SearchResult> {
  const q = normalizeQuery(query.q);
  const page = query.page ?? 1;
  const limit = query.limit ?? 10;

  if (!q) return { posts: [], total: 0, totalAll: 0, page, totalPages: 0, query: "" };

  // 資格切替・ページ送りで同じ結果を再取得しない。
  // 保持は直近1検索だけ。失敗した取得は次の操作で再試行できる。
  if (cachedQuery?.q !== q) {
    const results = getPagefind().then((engine) => rankedResults(engine, q));
    const cached = { q, results, entryAt: new Map<number, Promise<SearchIndexEntry>>() };
    cachedQuery = cached;
    void results.catch(() => { if (cachedQuery === cached) cachedQuery = null; });
  }
  const cached = cachedQuery;
  const results = await cached.results;
  const entryAt = (i: number) => {
    let entry = cached.entryAt.get(i);
    if (!entry) {
      entry = results[i]!.data().then(toEntry);
      cached.entryAt.set(i, entry);
      void entry.catch(() => { if (cached.entryAt.get(i) === entry) cached.entryAt.delete(i); });
    }
    return entry;
  };

  // カテゴリはパスから決まるので、絞り込むときだけ全件の data() が要る。未指定なら表示する分だけ取る
  let total: number;
  let paged: SearchIndexEntry[];
  if (query.category) {
    const all = await Promise.all(results.map((_, i) => entryAt(i)));
    const filtered = all.filter((e) => e.category === query.category);
    total = filtered.length;
    paged = filtered.slice((page - 1) * limit, page * limit);
  } else {
    total = results.length;
    const start = Math.max(0, (page - 1) * limit);
    const end = Math.min(total, page * limit);
    paged = await Promise.all(Array.from({ length: Math.max(0, end - start) }, (_, k) => entryAt(start + k)));
  }
  const totalPages = Math.ceil(total / limit);

  return { posts: paged, total, totalAll: results.length, page, totalPages, query: query.q.trim() };
}

export async function getSuggestions(
  q: string,
  limit = 5
): Promise<string[]> {
  if (q.length < 2) return [];
  try {
    const engine = await getPagefind();
    const results = await rankedResults(engine, normalizeQuery(q));
    const top = results.slice(0, limit);
    const dataList = await Promise.all(top.map((r) => r.data()));
    return dataList.map((d) => d.meta.title ?? "").filter(Boolean);
  } catch {
    return [];
  }
}
