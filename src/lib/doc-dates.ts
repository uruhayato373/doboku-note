/**
 * 記事の更新日・公開日の優先順位（OGP の modifiedTime・JSON-LD・カード・記事ヘッダ・トップの新着が使う）。
 *
 * 真実源は frontmatter の `dateModified`（check-mdx-dates が欠落を止め、pre-commit が書く）。
 * 以前は場所ごとに順番が違い、同じ記事で OGP と JSON-LD の更新日が食い違っていた（DN-1364）。
 */
import type { DocMeta } from './docs';

type DateFields = Pick<DocMeta, 'dateModified' | 'updatedAt' | 'lastRewrittenAt' | 'publishedAt' | 'created'>;

/** 最終更新日。更新の記録が無ければ undefined（公開日では埋めない） */
export function docModifiedAt(meta: DateFields): string | undefined {
  return meta.dateModified || meta.updatedAt || meta.lastRewrittenAt || undefined;
}

/** 公開日 */
export function docPublishedAt(meta: DateFields): string | undefined {
  return meta.publishedAt || meta.created || undefined;
}

/** 並べ替え・カードに出す日付（更新日、無ければ公開日） */
export function docLatestAt(meta: DateFields): string | undefined {
  return docModifiedAt(meta) || docPublishedAt(meta);
}
