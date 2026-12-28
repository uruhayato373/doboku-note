/**
 * standards-chapter-labels — 章記事の編・章の表示の語。
 *
 * 柱で切った共通仕様書は「第N編 編名」「第N章 章名」、目次（outline）で切った工事必携の要綱は manifest の
 * bookLabel・chapterLabel（`土木工事編`・`第1章`・`Ⅰ．`）を使う。server-only を持たないので、公開データの
 * 生成（scripts/build/build-standards-data.ts が読む standards-structured-data）からも使える。
 */

type ChapterLabelSource = {
  bookNumber: number;
  bookTitle: string;
  bookLabel?: string;
  chapterNumber: number;
  chapterTitle: string;
  chapterLabel?: string;
};
type ChapterLabelFields<K extends keyof ChapterLabelSource> = Pick<ChapterLabelSource, K>;

/** 編の表示（`第1編 共通編`。目次（outline）で切った文書は設定の編の名前）。 */
export function standardBookLabel(chapter: ChapterLabelFields<'bookNumber' | 'bookTitle' | 'bookLabel'>): string {
  return chapter.bookLabel ?? `第${chapter.bookNumber}編 ${chapter.bookTitle}`;
}

/** 章の番号の語（`第3章`。目次で切った文書は原本の語 `第1章`・`Ⅰ．`、番号の無い章は空）。 */
function standardChapterNumberLabel(chapter: ChapterLabelFields<'chapterNumber' | 'chapterLabel'>): string {
  return chapter.chapterLabel ?? `第${chapter.chapterNumber}章`;
}

/** 章の見出し（`第3章 無筋・鉄筋コンクリート`）。 */
export function standardChapterHeading(chapter: ChapterLabelFields<'chapterNumber' | 'chapterLabel' | 'chapterTitle'>): string {
  const label = standardChapterNumberLabel(chapter);
  // 原本の題名に番号が残る章がある（`7．` と `７．設計図書の照査`）。番号は 1 回だけ出す
  const number = label.normalize('NFKC').match(/^(\d+)\.$/)?.[1];
  const inTitle = chapter.chapterTitle.normalize('NFKC').match(/^(\d+)\./)?.[1];
  return number && number === inTitle ? chapter.chapterTitle : [label, chapter.chapterTitle].filter(Boolean).join(' ');
}

/** 章が 1 つだけで、編の名と章の見出しが同じか（付表・必携に多い）。同じなら名前は 1 回だけ出す。 */
export function isSameAsBook(bookLabel: string, chapters: readonly ChapterLabelFields<'chapterNumber' | 'chapterLabel' | 'chapterTitle'>[]): boolean {
  const plain = (text: string) => text.normalize('NFKC').replace(/\s/g, '');
  const [only] = chapters;
  return chapters.length === 1 && only !== undefined && plain(standardChapterHeading(only)) === plain(bookLabel);
}
