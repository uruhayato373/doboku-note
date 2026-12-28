import { getCategoryLabel } from '@/lib/categories';
import { getPublicDocPath } from '@/lib/content-routes';
import { classifyDoc, isCareerDoc } from '@/lib/doc-classifier';
import type { DocMeta } from '@/lib/docs';
import { extractReferencesSection } from '@/lib/extract-references';
import { extractHeadings, type TocHeading } from '@/lib/toc';
import { resolvePrimaryNext } from '@/lib/primary-next';
import type { ResumeDoc, ResumeIndex } from './target';

const QUESTION_GROUPS = new Set(['primary', 'secondary', 'pastExam']);

/** 見出しの並びの指紋（32bit FNV-1a）。設問の追加・入れ替えで変わる */
function headingsVersion(ids: readonly string[]): string {
  let h = 0x811c9dc5;
  for (const ch of ids.join('\n')) h = Math.imul(h ^ ch.codePointAt(0)!, 0x01000193) >>> 0;
  return h.toString(36);
}

/** 設問の見出しだけを取り出す（「問題 No.12」「問12」「Ⅰ-1-3」「設問1(2)」、測量士の午後は「No.1 問A」） */
function questionLabels(headings: readonly { id: string; text: string; level: number }[]): Record<string, string> {
  let parent = '';
  const rows = headings.flatMap(({ id, text, level }) => {
    const t = text.normalize('NFKC');
    if (level === 2) parent = t.match(/No\.\s*\d+/i)?.[0].replace(/\s/g, '') ?? '';
    const no = t.match(/^(?:【?問題?|No\.?)\s*(?:No\.?\s*)?(\d+)/i)?.[1];
    if (no) return [[id, `問${no}`] as const];
    const label = t.match(/^(?:問題\s*)?([IVX]+(?:-\d+)+)/)?.[1] ?? t.match(/^設問\s*\d+(?:\(\d+\))?/)?.[0];
    if (label) return [[id, label] as const];
    const branch = level > 2 && parent ? t.match(/^問([A-Z])(?![A-Za-z])/)?.[0] : undefined;
    return branch ? [[id, `${parent} ${branch}`] as const] : [];
  });
  return Object.fromEntries(rows);
}

/** 記録できる記事（資格試験の公開記事。転職・キャリアは除く） */
export function isResumable(doc: DocMeta): boolean {
  return doc.published !== false && Boolean(doc.category) && !isCareerDoc(doc) && getPublicDocPath(doc.slug).startsWith('/exam/');
}

/** 版と設問を数える見出し。記録する側（記事のページ）と一覧（/resume/<資格>.json）が同じものを使う */
export function resumeHeadings(content: string): TocHeading[] {
  return extractHeadings(extractReferencesSection(content).strippedContent, 2, 3);
}

/** 記事のページが記録に使う値。記録しない記事は null */
export function resumeRecord(doc: DocMeta, content: string): { category: string; slug: string; version: string; lastQuestion?: string } | null {
  if (!isResumable(doc)) return null;
  const headings = resumeHeadings(content);
  const last = QUESTION_GROUPS.has(classifyDoc(doc)) ? Object.keys(questionLabels(headings)).at(-1) : undefined;
  return { category: doc.category!, slug: doc.slug, version: headingsVersion(headings.map((h) => h.id)), ...(last ? { lastQuestion: last } : {}) };
}

export function buildResumeIndex(category: string, docs: readonly DocMeta[], headingsOf: (doc: DocMeta) => readonly TocHeading[], findDoc: (slug: string) => DocMeta | undefined): ResumeIndex {
  const rows: Record<string, ResumeDoc> = {};
  for (const doc of docs.filter(isResumable)) {
    const headings = headingsOf(doc);
    const q = QUESTION_GROUPS.has(classifyDoc(doc)) ? questionLabels(headings) : {};
    const next = resolvePrimaryNext(doc, docs, undefined, findDoc);
    rows[doc.slug] = {
      p: getPublicDocPath(doc.slug),
      t: doc.shortTitle ?? doc.title,
      r: headingsVersion(headings.map((h) => h.id)),
      ...(Object.keys(q).length ? { q } : {}),
      ...('next' in next && Object.keys(q).length ? { n: [next.next.href, next.next.title] as const } : {}),
    };
  }
  return { label: getCategoryLabel(category), docs: rows };
}
