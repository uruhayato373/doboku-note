// 基準書の本文中の条文の参照（「第1編1-1-1-22建設副産物の規定」「第3編第2章第10節仮設工の規定」）を、その条・節・章へのリンクにする。
// 基準書の読者は条文を確かめに来ていて、回遊のクリックは基準書の中（章・文書・目次）に集まる（2026-12-03 の GA4 28 日）。
// 純粋関数だけを置く（行き先の組み立ては呼ぶ側が resolve で渡す。サイトは standards-clause-resolver.ts）。
// 原文の文字は変えない。解決できない参照・見出し・コード・既存のリンク・HTML/JSX の行・自分自身の条は触らない。

/** 条（第N編 は任意）・節・章の参照。長い形から先に当てる。 */
import { standardArticleAnchor, standardSectionAnchor } from './standards-heading-ids.mjs';

const REF_RE = /(第(\d+)編第(\d+)章第(\d+)節)|(第(\d+)編第(\d+)章)(?!第\d+節)|((?:第(\d+)編)?(?<![\d－表図式真-])(\d+)-(\d+)-(\d+)-(\d+)(?![\d-]))/g;
/** 参照の直前を見て、どの文書を指すかを決める語（「共仕」「特仕」は中部などの略記） */
const COMMON_HINT = /(共仕|共通仕様書)[」』]?\s*$/;
const SPECIAL_HINT = /(特仕|特記仕様書)[」』]?\s*$/;
const HINT_WINDOW = 14;
const ARTICLE_HEADING_RE = /^#{1,6}\s+(\d+-\d+-\d+-\d+)/;

/**
 * 文書の章の目録から、参照の番号 → 行き先の索引を作る。
 * @param {Array<{ chapterId: string, bookNumber: number, chapterNumber: number, splitBySection?: boolean, sections: Array<{ number: number, headingText: string, articles: Array<{ number: string, headingText: string }> }> }>} chapters
 * @param {{ chapterHref: (chapter: object) => string }} paths 章の URL（国交省版へのまとめは呼ぶ側が決める）
 */
export function buildClauseIndex(chapters, { chapterHref }) {
  const articles = new Map();
  const sections = new Map();
  const chaptersByKey = new Map();
  for (const chapter of chapters) {
    const base = chapterHref(chapter);
    const chapterKey = `${chapter.bookNumber}-${chapter.chapterNumber}`;
    if (!chaptersByKey.has(chapterKey)) chaptersByKey.set(chapterKey, base);
    for (const section of chapter.sections ?? []) {
      const sectionBase = chapter.splitBySection ? `${base}-${section.number}` : base;
      const sectionKey = `${chapterKey}-${section.number}`;
      if (!sections.has(sectionKey)) {
        sections.set(sectionKey, chapter.splitBySection ? sectionBase : `${base}#${standardSectionAnchor(chapter.chapterId, section.number)}`);
      }
      for (const article of section.articles ?? []) {
        // 特記仕様書は条番号に「特仕」を付ける（特仕1-2-3-1）。本文の参照は「特仕」1-2-3-1 と番号だけを書く
        const number = article.number.replace(/^\D+/, '');
        if (!articles.has(number)) articles.set(number, `${sectionBase}#${standardArticleAnchor(article.number)}`);
      }
    }
  }
  return { articles, sections, chapters: chaptersByKey };
}

/** 参照 1 件を索引で引く。見つからなければ null。 */
export function lookupClause(index, ref) {
  if (!index) return null;
  if (ref.kind === 'article') return index.articles.get(ref.number) ?? null;
  if (ref.kind === 'section') return index.sections.get(ref.number) ?? null;
  return index.chapters.get(ref.number) ?? null;
}

function parseMatch(m) {
  if (m[1]) return { kind: 'section', number: `${m[2]}-${m[3]}-${m[4]}` };
  if (m[5]) return { kind: 'chapter', number: `${m[6]}-${m[7]}` };
  const book = m[9];
  // 「第3編1-2-…」のように編と番号の先頭が食い違うものは誤記か別の書き方なので触らない
  if (book && book !== m[10]) return null;
  return { kind: 'article', number: `${m[10]}-${m[11]}-${m[12]}-${m[13]}` };
}

/** 直前の文字から、参照先の文書の種類（common / special / 無指定）を決める。 */
export function referenceHint(before) {
  const tail = before.slice(-HINT_WINDOW);
  if (COMMON_HINT.test(tail)) return 'common';
  if (SPECIAL_HINT.test(tail)) return 'special';
  return null;
}

function linkText(text, resolve, currentArticle, counter) {
  return text.replace(REF_RE, (...args) => {
    const m = args.slice(0, 14);
    // 置換関数の引数: 一致・13 個の組・位置・元の文字列
    const offset = args[14];
    const whole = args[15];
    const ref = parseMatch(m);
    if (!ref) return m[0];
    if (ref.kind === 'article' && ref.number === currentArticle) return m[0];
    const href = resolve(ref, referenceHint(whole.slice(0, offset)));
    if (!href) { counter.unresolved += 1; return m[0]; }
    counter.linked += 1;
    return `<StandardClauseLink href="${href}">${m[0]}</StandardClauseLink>`;
  });
}

/** 行の中の、触ってはいけない部分（インラインコード・既存のリンク・HTML/JSX のタグ）を除いて置き換える。 */
const PROTECTED_INLINE = /(`[^`]*`|\[[^\]]*\]\([^)]*\)|<[^>]+>)/g;

/**
 * Markdown の本文の参照をリンクにする。
 * @param {string} markdown
 * @param {(ref: { kind: 'article'|'section'|'chapter', number: string }, hint: 'common'|'special'|null) => string|null} resolve
 * @returns {{ markdown: string, linked: number, unresolved: number }}
 */
export function linkClauseReferences(markdown, resolve) {
  const counter = { linked: 0, unresolved: 0 };
  let fenced = false;
  let comment = false;
  let currentArticle = null;
  const lines = markdown.split('\n').map((line) => {
    const trimmed = line.trimStart();
    if (/^(```|~~~)/.test(trimmed)) { fenced = !fenced; return line; }
    if (fenced) return line;
    if (comment) { if (line.includes('-->')) comment = false; return line; }
    if (trimmed.startsWith('<!--')) { if (!line.includes('-->')) comment = true; return line; }
    const heading = ARTICLE_HEADING_RE.exec(trimmed);
    if (heading) { currentArticle = heading[1]; return line; }
    if (/^#{1,6}\s/.test(trimmed) || trimmed.startsWith('<')) return line;
    return line.split(PROTECTED_INLINE).map((part, i) => (i % 2 === 1 ? part : linkText(part, resolve, currentArticle, counter))).join('');
  });
  return { markdown: lines.join('\n'), ...counter };
}
