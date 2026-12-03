/**
 * 地方整備局版の章を、国交省版（正本）の章へまとめる判定。
 * content/site/standards-articles/comparison.json（build-standards-comparison・条ごとの比較）だけを読み、
 * ページ生成・リンク・_redirects が同じ答えを使う。改訂で違いが出れば自動でその章のページが戻る。
 *
 * - 本文がすべて同じ文書（status: identical）で、地方の訂正・追加の差し込みも無い → 文書ごと国交省版へまとめる
 * - 違いのある文書（different・差し込みのある identical）→ 違う章（changedChapterIds）と差し込みのある章
 *   （amendedChapterIds）だけ自分のページを持ち、それ以外の章は国交省版へまとめる
 * - 比較の対象外の文書（北海道の工事仕様書・原本が同じ沖縄版など）と共通仕様書以外は、まとめない
 */
export const CHAPTER_BASELINE = { agencyId: 'mlit', documentId: 'common' };

const rowOf = (comparison, agencyId, documentId) =>
  comparison.rows.find((row) => row.agencyId === agencyId && row.documentId === documentId);

const ownChapters = (row) => new Set([...(row.changedChapterIds ?? []), ...(row.amendedChapterIds ?? [])]);

/** 文書ごとまとめる（章ページを 1 つも作らない）文書 */
export function mergedChapterDocuments(comparison) {
  return comparison.rows.filter((row) => row.status === 'identical' && ownChapters(row).size === 0);
}

export function isMergedChapterDocument(comparison, agencyId, documentId) {
  return mergedChapterDocuments(comparison).some(
    (row) => row.agencyId === agencyId && row.documentId === documentId,
  );
}

/** 章のページがどの文書にあるか（{ agencyId, documentId }）。まとめる章は国交省版、それ以外は自分。 */
export function chapterHome(comparison, agencyId, documentId, chapterId) {
  const row = rowOf(comparison, agencyId, documentId);
  if (!row || (row.status !== 'identical' && row.status !== 'different')) return { agencyId, documentId };
  return ownChapters(row).has(chapterId) ? { agencyId, documentId } : CHAPTER_BASELINE;
}
