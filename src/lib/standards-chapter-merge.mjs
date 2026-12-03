/**
 * 国交省版（正本）と本文が同じ地方整備局版の章ページを、国交省版へまとめる判定。
 * content/site/standards-articles/comparison.json の status が identical の文書だけが対象で、
 * 改訂で差分が出れば自動で章ページが戻る。ページ生成・リンク・_redirects が同じ答えを使う。
 */
export const CHAPTER_BASELINE = { agencyId: 'mlit', documentId: 'common' };

export function mergedChapterDocuments(comparison) {
  // 本文が同じでも、地方の訂正・追加を差し込んだ文書（中国版）はまとめない。まとめると差し込みが画面に出ない
  return comparison.rows.filter((row) => row.status === 'identical' && !(row.amendedChapterIds?.length > 0));
}

export function isMergedChapterDocument(comparison, agencyId, documentId) {
  return mergedChapterDocuments(comparison).some(
    (row) => row.agencyId === agencyId && row.documentId === documentId,
  );
}
