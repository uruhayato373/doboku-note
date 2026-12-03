import 'server-only';

import comparisonJson from '@/../content/site/standards-articles/comparison.json';
import reviewJson from '@/../content/sources/standards/comparison-review.json';
/** 章記事に差し込んだ訂正・追加の始まりの目印（scripts/lib/standards-amendments.mjs の AMENDMENT_BLOCK_START と同じ） */
const AMENDMENT_BLOCK_START = '{/* amendments:start */}';
import { getStandardChapters, readStandardChapterMarkdown, standardChapterPath, standardSectionPagePath } from '@/lib/standards-articles';
import { getStandardDocument } from '@/lib/standards';
import { standardArticleAnchor } from '@/lib/standards-heading-ids.mjs';

/**
 * 国交省版（正本）の条に添える「地方整備局との違い」の注記（2026-12-03・国交省版を正本にした作り直しの段階 4）。
 *   regional … その条が国交省版と違う局（北陸・四国など）と、局の版の該当の条へのリンク
 *   amended  … 中国地方整備局が訂正・追加を差し込んだ条（中国版の該当の条へのリンク）
 *   variant  … 国交省の HTML 版と PDF 版（全地方整備局版と同じ）で文言が違う条（台帳の national-variant）
 * 真実源は comparison.json（build-standards-comparison）と台帳 content/sources/standards/comparison-review.json。
 */
export type ArticleNote =
  | { kind: 'regional' | 'amended'; agencyName: string; href: string }
  | { kind: 'variant'; reason: string };

type Change = { agencyId: string; agencyName: string; chapterId: string; articleIds?: string[] };
type Row = { agencyId: string; documentId: string; agencyName: string; amendedChapterIds?: string[] };

let cache: Map<string, ArticleNote[]> | null = null;

const ARTICLE_LINE = /^#{2,6}\s+(\d+-\d+-\d+-\d+)/u;

/** 局の章の Markdown から、訂正・追加の差し込みが入っている条の番号を集める */
function amendedArticles(agencyId: string, documentId: string, chapterId: string): string[] {
  const chapter = getStandardChapters(agencyId, documentId).find((c) => c.chapterId === chapterId);
  if (!chapter) return [];
  const found = new Set<string>();
  let current: string | null = null;
  for (const line of readStandardChapterMarkdown(agencyId, documentId, chapter).split('\n')) {
    const m = ARTICLE_LINE.exec(line);
    if (m) current = m[1]!;
    else if (current && line.includes(AMENDMENT_BLOCK_START)) found.add(current);
  }
  return [...found];
}

function articleHref(agencyId: string, documentId: string, number: string): string {
  const document = getStandardDocument(agencyId, documentId);
  const [b, c, s] = number.split('-');
  const chapter = getStandardChapters(agencyId, documentId).find((entry) => entry.chapterId === `${b}-${c}`);
  if (!document || !chapter) return '';
  const page = chapter.splitBySection ? standardSectionPagePath(document, chapter, Number(s)) : standardChapterPath(document, chapter);
  return `${page}#${standardArticleAnchor(number)}`;
}

function build(): Map<string, ArticleNote[]> {
  const notes = new Map<string, ArticleNote[]>();
  const add = (number: string, note: ArticleNote) => {
    if (!notes.has(number)) notes.set(number, []);
    const list = notes.get(number)!;
    if (note.kind === 'variant' ? !list.some((n) => n.kind === 'variant') : !list.some((n) => n.kind === note.kind && 'agencyName' in n && n.agencyName === note.agencyName)) list.push(note);
  };
  const comparison = comparisonJson as unknown as { changes: Change[]; rows: Row[] };
  for (const change of comparison.changes) {
    for (const number of change.articleIds ?? []) {
      add(number, { kind: 'regional', agencyName: change.agencyName, href: articleHref(change.agencyId, 'common', number) });
    }
  }
  for (const row of comparison.rows) {
    for (const chapterId of row.amendedChapterIds ?? []) {
      for (const number of amendedArticles(row.agencyId, row.documentId, chapterId)) {
        add(number, { kind: 'amended', agencyName: row.agencyName, href: articleHref(row.agencyId, row.documentId, number) });
      }
    }
  }
  const entries = (reviewJson as { entries: Record<string, { verdict: string; kind?: string; reason: string }> }).entries;
  for (const [key, entry] of Object.entries(entries)) {
    if (entry.kind !== 'national-variant') continue;
    const number = key.split('|')[1]!;
    add(number, { kind: 'variant', reason: entry.reason.replace(/^国交省の HTML 版と PDF 版（全地方整備局版と同じ）の食い違い。地方の違いではない。/u, '') });
  }
  return notes;
}

/** 国交省版の条の注記（無ければ空） */
export function getArticleNotes(number: string): ArticleNote[] {
  cache ??= build();
  return cache.get(number) ?? [];
}

/** 注記のある条の番号（本文へ注記を差し込む位置） */
function articlesWithNotes(): Set<string> {
  cache ??= build();
  return new Set(cache.keys());
}

/**
 * 国交省版の章・節の本文で、注記のある条の見出しの直後に <StandardArticleNotes> を差し込む。
 * 国交省版以外の文書と、本文の行の位置で枠を置く処理（withInlineSlots）の前では呼ばない（行がずれる）。
 */
export function withArticleNotes(markdown: string, document: { agencyId: string; documentId: string }): string {
  if (document.agencyId !== 'mlit' || document.documentId !== 'common') return markdown;
  const targets = articlesWithNotes();
  return markdown
    .split('\n')
    .map((line) => {
      const m = ARTICLE_LINE.exec(line);
      return m && targets.has(m[1]!) ? `${line}\n\n<StandardArticleNotes number="${m[1]}" />` : line;
    })
    .join('\n');
}
