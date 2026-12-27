import backlinksJson from '@/config/past-exam-backlinks.json';
import civilIndex1 from '@/config/civil-exam-textbook-index.json';
import civilIndex2 from '@/config/civil-exam-textbook-index-2.json';
import peLinks from '@/config/pe-construction-exam-keyword-links.json';
import overridesJson from '@/config/primary-next.json';
import { getCategoryHubPath, getCategoryLabel } from '@/lib/categories';
import { getPublicDocPath } from '@/lib/content-routes';
import { classifyDoc, getGroupLabel, isCareerDoc } from '@/lib/doc-classifier';
import type { DocMeta } from '@/lib/docs';
import { examYearIn, examYearLabel, examYearRank } from '@/lib/exam-year.mjs';
import { examYearOrder, findYearSiblings } from '@/lib/exam-year-nav.mjs';
import { resolveArticleSeriesNav, type SeriesGroupOf } from '@/lib/next-in-series';
import { resolveNextSteps } from '@/lib/next-step';
import { getPillarExamQuestions } from '@/lib/pillar-exam-questions';
import { relatedTextbooks } from '@/lib/related-textbooks';

/**
 * 記事末で 1 件だけ強調する「次に解く・次に読む」（PrimaryNext.tsx が描く）。無料の行き先だけで、商品・広告は選ばない。
 * 決め方の順: 記事ごとの指定（primary-next.json）→ 設問との対応表（教科書・用語）→ 記事の並び（過去問は次の問題用紙）→ 資格の最新の過去問 → 資格ページの節。
 * 題名の似ている記事では選ばない。適切な行き先が無い記事は skip に理由を返し、枠を出さない（検査 check-learning-entry.ts が全記事を列挙する）。
 */
type NextRule = 'explicit' | 'question-index' | 'same-year' | 'older-year' | 'series' | 'latest-exam' | 'textbook' | 'hub';

export interface PrimaryNext {
  readonly kind: 'solve' | 'read' | 'write';
  readonly title: string;
  readonly reason: string;
  readonly href: string;
  readonly rule: NextRule;
  /** 行き先の記事（サムネイル用）。資格ページの節へ送るときは無い */
  readonly doc?: DocMeta;
}
export type PrimaryNextResult = { readonly next: PrimaryNext } | { readonly skip: string };

type CivilIndex = { textbookToQuestions: Record<string, { examSlug: string; section: string; anchor: string; score: number }[]> };
type Backlink = { examSlug: string; year: string; question: string; anchor: string };
const CIVIL: Record<string, CivilIndex> = { 'civil-construction-1': civilIndex1 as unknown as CivilIndex, 'civil-construction-2': civilIndex2 as unknown as CivilIndex };
const BACKLINKS = backlinksJson as Record<string, Backlink[]>;
const PE_SUBJECTS = peLinks.articleLevel.subjects as Record<string, string[]>;
type Override = { to?: string; paper?: string; use?: 'series'; kind?: PrimaryNext['kind']; reason?: string; skip?: string };
const OVERRIDES = (overridesJson as { pages: Record<string, Override> }).pages;

const PAST_GROUPS = new Set(['primary', 'secondary', 'pastExam']);
const titleOf = (doc: DocMeta) => doc.shortTitle ?? doc.title;
const isPast = (doc: DocMeta) => PAST_GROUPS.has(classifyDoc(doc));
const isWrittenExam = (doc: DocMeta) => classifyDoc(doc) === 'secondary' || /secondary|kijutsu|gogo/.test(doc.slug) || doc.category === 'pe-construction';
const newestFirst = (a: DocMeta, b: DocMeta) => (examYearOrder(b.slug) ?? -1) - (examYearOrder(a.slug) ?? -1) || a.slug.localeCompare(b.slug);

export function resolvePrimaryNext(current: DocMeta, docs: readonly DocMeta[], ownGroup?: SeriesGroupOf, findDoc?: (slug: string) => DocMeta | undefined): PrimaryNextResult {
  const category = current.category;
  if (!category) return { skip: '資格・領域に属さないページ' };
  if (isCareerDoc(current)) return { skip: '転職・キャリアの記事は専用の次の行き先（CareerNextStepNav）が受ける' };
  const usable = docs.filter((d) => d.category === category && d.slug !== current.slug && d.published !== false && !isCareerDoc(d));
  const bySlug = new Map(usable.map((d) => [d.slug, d]));
  const group = classifyDoc(current);
  const key = current.slug.slice(category.length + 1);
  const to = (doc: DocMeta, rule: NextRule, kind: PrimaryNext['kind'], reason: string, extra: { hash?: string; title?: string } = {}): PrimaryNextResult => ({
    next: { kind, rule, reason, doc, title: extra.title ?? titleOf(doc), href: `${getPublicDocPath(doc.slug)}${extra.hash ? `#${extra.hash}` : ''}` },
  });
  const solve = (doc: DocMeta): PrimaryNext['kind'] => (isWrittenExam(doc) ? 'write' : 'solve');

  // 1. 記事ごとの指定
  const o = OVERRIDES[current.slug];
  if (o?.skip) return { skip: o.skip };
  const target = o?.to ? docs.find((d) => d.slug === o.to && d.published !== false) ?? findDoc?.(o.to) : o?.paper ? newestPaper(o.paper, usable) : undefined;
  if (o && target) return to(target, 'explicit', o.kind ?? (isPast(target) ? solve(target) : 'read'), o.reason!);

  // 2. 設問との対応表（教科書・分野の要点・総監の用語）
  const civil = CIVIL[category];
  if (civil && !isPast(current)) {
    const hit = [...(civil.textbookToQuestions[key] ?? [])]
      .map((e) => ({ ...e, doc: bySlug.get(`${category}-${e.examSlug}`), no: e.section.match(/^問題-(?:no)?(\d+)$/)?.[1] }))
      .filter((e) => e.doc && e.no)
      .sort((a, b) => b.score - a.score || newestFirst(a.doc!, b.doc!))[0];
    if (hit) return to(hit.doc!, 'question-index', solve(hit.doc!), isWrittenExam(hit.doc!)
      ? '読んだ分野が出た第2次検定の問題で、答えを自分の言葉で書いて確かめます。'
      : '読んだ分野が出た過去問で、選択肢を見分けられるか確かめます。', { hash: hit.anchor, title: `${titleOf(hit.doc!)} 問${hit.no}` });
  }
  if (category === 'pe-comprehensive-management' && !isPast(current)) {
    const link = BACKLINKS[key]?.find((b) => bySlug.has(b.examSlug));
    if (link) return to(bySlug.get(link.examSlug)!, 'question-index', 'solve', 'この用語が問われた択一の設問で、言葉の使い分けを確かめます。', { hash: link.anchor, title: `${link.year} ${link.question}` });
    const year = getPillarExamQuestions(current.slug)?.by_year[0];
    const question = year?.questions[0];
    const doc = year && bySlug.get(year.exam_slug);
    if (question && doc) return to(doc, 'question-index', 'solve', 'この管理の用語が問われた、いちばん新しい年度の設問です。', { hash: question.anchor, title: `${examYearLabel(year.year)} ${question.heading}` });
  }
  if (category === 'pe-construction' && group === 'keyword') {
    const subject = Object.entries(PE_SUBJECTS).find(([, slugs]) => slugs.includes(key))?.[0];
    const paper = subject && usable.filter((d) => new RegExp(`^pe-construction-r\\d{2}-${subject}$`).test(d.slug)).sort(newestFirst)[0];
    if (paper) return to(paper, 'question-index', 'write', '同じ科目の記述式の問題で、論点を答案の骨子にしてみます。');
  }

  // 3. 過去問: 同じ年度の次の問題用紙 → 同じ区分の 1 つ前の年度 → 関連する教科書
  if (isPast(current) && o?.use !== 'series') {
    const pair = nextPaperOfYear(key, category, bySlug);
    if (pair) return to(pair, 'same-year', solve(pair), /-past-problems$/.test(pair.slug) ? '基礎を読んだ分野の過去問で、書いて確かめます。' : '同じ回の続きの問題です。続けて解くと本番の範囲がそろいます。');
    const older = bySlug.get(findYearSiblings(current.slug, [current.slug, ...bySlug.keys()]).older ?? '') ?? olderSitting(current.slug, bySlug)
      // 令和元年度の再試験は、同じ科目の平成 30 年度へ
      ?? bySlug.get(current.slug.replace('-r01-retry-', '-h30-'));
    if (older) return to(older, 'older-year', solve(older), '同じ区分の 1 つ前の年度です。くり返し出る論点が見つかります。');
    const chapter = relatedTextbooks(current, usable).map((row) => bySlug.get(row.slug)).find(Boolean);
    if (chapter) return to(chapter, 'textbook', 'read', 'この年度でいちばん多く問われた分野の教科書の章です。');
  }

  // 4. 記事の並び（資格ページ・手引きと同じ順）。ガイドは並びより先に最新の過去問へ送る
  const latest = o?.use !== 'series' && group === 'guide' && category !== 'civil-practice' && category !== 'laws' ? latestExam(current, category, usable) : undefined;
  if (latest) return to(latest, 'latest-exam', solve(latest), isWrittenExam(latest) ? '読んだ進め方を、いちばん新しい年度の問題で書いて試します。' : '読んだ進め方を、いちばん新しい年度の過去問で試します。');
  if (group === 'textbook' || group === 'keyword') {
    const practice = sameField(current, usable);
    if (practice) return to(practice, 'question-index', 'solve', '同じ分野の問題で、読んだ内容を確かめます。');
  }
  const series = resolveArticleSeriesNav(category, current.slug, [...usable, current], ownGroup);
  const following = series?.next && docs.find((d) => d.slug === series.next!.slug);
  if (following) return to(following, 'series', isPast(following) ? solve(following) : 'read', `「${series.heading}」の順で、この記事の次に読む記事です。`);
  const chapter = group === 'textbook' ? [...usable].filter((d) => classifyDoc(d) === 'textbook' && (d.textbook_order ?? 999) > (current.textbook_order ?? 999)).sort((a, b) => (a.textbook_order ?? 999) - (b.textbook_order ?? 999))[0] : undefined;
  if (chapter) return to(chapter, 'series', 'read', '教科書の順で、この章の次に読む章です。');

  // 5. 並びの最後: 戻って別の列を選べる資格・領域のページ
  return { next: { kind: 'read', rule: 'hub', title: isPast(current) ? `${getGroupLabel(category, group)}の一覧から選ぶ` : `${getCategoryLabel(category)}の一覧から選ぶ`, reason: 'この並びはここで最後です。ほかの年度や分野を選べます。', href: isPast(current) ? `${getCategoryHubPath(category)}#sec-${group}` : getCategoryHubPath(category) } };
}

/** 同じ年度・同じ段階の続きの問題用紙（問題A→問題B、択一→記述、午前→午後）。最後の用紙は null */
const PAPER_ORDER: readonly (readonly [RegExp, string])[] = [
  [/-a$/, '-b'],
  [/^gozen-/, 'gogo-'],
  [/-primary$/, '-secondary'],
  [/-houreitou$/, '-tashi-kijutsu'],
  [/-tashi-kijutsu$/, '-kiso'],
  [/-basics$/, '-past-problems'],
  [/-kamoku-a$/, '-kamoku-b'],
  [/-1kyu-a$/, '-1kyu-b'],
  [/-strategy$/, '-management'],
  [/-management$/, '-technology'],
  [/-basic$/, '-aptitude'],
];
function nextPaperOfYear(key: string, category: string, bySlug: ReadonlyMap<string, DocMeta>): DocMeta | undefined {
  for (const [from, replacement] of PAPER_ORDER) {
    const doc = from.test(key) ? bySlug.get(`${category}-${key.replace(from, replacement)}`) : undefined;
    if (doc) return doc;
  }
  // 問ごとに分けたページ（応用情報の午後 q01〜・建設部門の II-1-1〜）は次の問
  const m = key.match(/^(.*-)(?:q\d{2}|i{1,3}(?:-\d+)+)$/);
  if (!m) return undefined;
  const prefix = `${category}-${m[1]}`;
  const siblings = [...bySlug.keys(), `${category}-${key}`].filter((s) => s.startsWith(prefix) && /^(?:q\d{2}|i{1,3}(?:-\d+)+)$/.test(s.slice(prefix.length))).sort();
  return bySlug.get(siblings[siblings.indexOf(`${category}-${key}`) + 1] ?? '') ?? bySlug.get(prefix.slice(0, -1));
}

const SITTING = /-([rh]\d{2}[ah])-/;
const sittingRank = (slug: string) => {
  const code = slug.match(SITTING)?.[1];
  return code ? (examYearRank(code.slice(0, 3)) ?? 0) * 2 + (code.endsWith('a') ? 1 : 0) : null;
};
/** 春期・秋期に分かれた試験（情報処理技術者）の 1 つ前の回。区分は同じ */
function olderSitting(slug: string, bySlug: ReadonlyMap<string, DocMeta>): DocMeta | undefined {
  const rank = sittingRank(slug);
  if (rank === null) return undefined;
  const family = slug.replace(SITTING, '-*-');
  return [...bySlug.values()].filter((d) => d.slug.replace(SITTING, '-*-') === family && sittingRank(d.slug)! < rank).sort((a, b) => sittingRank(b.slug)! - sittingRank(a.slug)!)[0];
}

/** `*` を年度にした slug のうち、いちばん新しい回 */
function newestPaper(pattern: string, usable: readonly DocMeta[]): DocMeta | undefined {
  const re = new RegExp(`^${pattern.replaceAll('*', '[rh]\\d{2}[ah]?')}$`);
  const rank = (d: DocMeta) => sittingRank(d.slug) ?? examYearOrder(d.slug) ?? 0;
  return usable.filter((d) => re.test(d.slug)).sort((a, b) => rank(b) - rank(a))[0];
}

/** ガイドから送る最新の過去問。第2次のガイドは第2次、ほかは資格ページの「次のステップ」の先頭と同じ */
function latestExam(current: DocMeta, category: string, usable: readonly DocMeta[]): DocMeta | undefined {
  const step = resolveNextSteps(category, usable, current.slug).find((s) => s.doc && isPast(s.doc))?.doc;
  if (step) return step;
  const papers = usable.filter((d) => isPast(d) && examYearIn(d.slug));
  const newest = Math.max(...papers.map((d) => examYearRank(examYearIn(d.slug)!) ?? 0));
  return papers.filter((d) => examYearRank(examYearIn(d.slug)!) === newest).sort((a, b) => a.slug.localeCompare(b.slug))[0];
}

/** 年度の無い分野別の問題（コンクリートの資格）を、記事が共有する分野のタグで結ぶ */
function sameField(current: DocMeta, usable: readonly DocMeta[]): DocMeta | undefined {
  const generic = new Set(['textbook', 'primary', 'past-questions', 'practice', 'keyword', 'guide']);
  const tags = new Set((current.tags ?? []).filter((t) => !generic.has(t)));
  return usable
    .filter((d) => isPast(d) && !examYearIn(d.slug))
    .map((d) => ({ d, n: (d.tags ?? []).filter((t) => tags.has(t)).length }))
    .filter((r) => r.n > 0)
    .sort((a, b) => b.n - a.n || a.d.slug.localeCompare(b.d.slug))[0]?.d;
}
