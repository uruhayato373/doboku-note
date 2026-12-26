#!/usr/bin/env node
// scripts/build/build-same-topic-links.mjs — 同じ論点へのリンクの索引 src/config/same-topic-links.json を作る（npm run refresh-indexes）。
//
//   q: 過去問の各問の解説の末尾に出す「別の年度の同じ論点の 1 問」
//   s: 1級土木の教科書の節（H2）の末尾に出す「この節の論点の過去問 1 問」
//
// 論点の根拠（どれも既存データ。似た語の部分一致では結ばない・対応が無ければ出さない）:
//   - 問題文の書き出しの主題が一致する（scripts/lib/same-topic.mjs の subjectOf）
//   - 1級・2級土木はさらに civil-exam-textbook-index の教材が重なること
//   - 総監はさらに exam-question-keywords.json のキーワードが重なること（キーワードだけの一致は論点がずれるので結ばない）
//   - 舗装・建築は問題の見出しの題が一致する
// 罠: 出力は生成物なので手で直さない。記事の見出しを変えたら作り直す（tests/same-topic-links.test.mjs が行き先の実在を検査）。
import { readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { REPO_ROOT, SITE_CONTENT_ROOT } from '../lib/repository-paths.mjs';
import { listFiles } from '../lib/fs-walk.mjs';
import { readJson } from '../lib/json-io.mjs';
import { isUnpublishedMdx } from '../lib/mdx-published.mjs';
import { writeJsonIfChanged } from '../lib/write-generated.mjs';
import { extractHeadings } from '../lib/heading-id.mjs';
import { examYearLabel, examYearRank } from '../../src/lib/exam-year.mjs';
import { headingTitle, isSameQuestion, parseQuestions, plain, subjectOf } from '../lib/same-topic.mjs';
import { isCliEntry } from '../lib/cli-run.mjs';

const OUT = join(REPO_ROOT, 'src/config/same-topic-links.json');
const SEASON = { a: '秋期', h: '春期', zenki: '前期', kouki: '後期', retry: '再試験' };

/** ディレクトリ名から、結んでよい範囲（family）と年度。対象外は null（年度の無い演習など） */
export function examPage(category, dir) {
  let m;
  if (/^civil-construction-[12]$/.test(category)) {
    m = /^(primary|secondary)-([hr]\d{2})(?:-(a|b|zenki|kouki))?$/.exec(dir);
    return m && { family: `${category}:${m[1]}`, year: m[2], season: SEASON[m[3]] };
  }
  if (category === 'pe-first-stage') {
    m = /^([hr]\d{2})-(retry-)?([a-z-]+)$/.exec(dir);
    return m && { family: `${category}:${m[3]}`, year: m[1], season: m[2] && SEASON.retry };
  }
  if (category === 'surveyor') {
    m = /^(primary|gozen|gogo)-([hr]\d{2})$/.exec(dir);
    return m && { family: `${category}:${m[1]}`, year: m[2] };
  }
  if (category === 'pe-comprehensive-management') {
    m = /^([hr]\d{2})-primary$/.exec(dir);
    return m && { family: category, year: m[1] };
  }
  if (category === 'pavement') {
    m = /^(grade-\d)-([hr]\d{2})$/.exec(dir);
    return m && { family: `${category}:${m[1]}`, year: m[2] };
  }
  if (category === 'pipe-work' || category === 'building-construction') {
    m = /^primary-([hr]\d{2})-(\dkyu)(?:-(a|b|zenki|kouki))?$/.exec(dir);
    return m && { family: `${category}:${m[2]}`, year: m[1], season: m[3] === 'zenki' || m[3] === 'kouki' ? SEASON[m[3]] : undefined };
  }
  if (category === 'concrete-chief-engineer') return /^primary-/.test(dir) ? { family: category } : null;
  m = /^(primary|secondary)-([hr]\d{2})([ah])?-/.exec(dir);
  return m && { family: `${category}:${m[1]}`, year: m[2], season: SEASON[m[3]] };
}

/** 主催の見出し「平成24年度 問題1」の年度コード */
function yearInHeading(heading) {
  const m = /(平成|令和)(元|\d+)年度/.exec(heading.normalize('NFKC'));
  return m && `${m[1] === '平成' ? 'h' : 'r'}${String(m[2] === '元' ? 1 : m[2]).padStart(2, '0')}`;
}

const shortHeading = (heading) => /(?:問題\s*(?:No\.?\s*)?\d+|No\.?\s*\d+|問\s*[0-9A-Z]+|[ⅠⅡⅢⅣ]\s*-\s*\d+(?:\s*-\s*\d+)?)/.exec(heading)?.[0] ?? heading;
const questionNo = (heading) => /(\d+)\s*(?:\D*)$/.exec(shortHeading(heading))?.[1];

function loadPages(root) {
  return listFiles(root, { match: (_p, name) => name === 'article.mdx' })
    .map((path) => ({ path, category: basename(dirname(dirname(path))), dir: basename(dirname(path)) }))
    .filter((p) => dirname(dirname(dirname(p.path))) === root)
    .sort((a, b) => a.path.localeCompare(b.path))
    .flatMap((p) => {
      const content = readFileSync(p.path, 'utf8');
      return isUnpublishedMdx(content) ? [] : [{ ...p, slug: `${p.category}-${p.dir}`, content }];
    });
}

export function buildSameTopicLinks(root = SITE_CONTENT_ROOT) {
  const civilIndex = { 'civil-construction-1': readJson(REPO_ROOT, 'src/config/civil-exam-textbook-index.json'), 'civil-construction-2': readJson(REPO_ROOT, 'src/config/civil-exam-textbook-index-2.json') };
  const keywords = readJson(REPO_ROOT, 'src/config/exam-question-keywords.json');
  const pages = loadPages(root);

  const questions = [];
  for (const page of pages) {
    const info = examPage(page.category, page.dir);
    if (!info) continue;
    for (const q of parseQuestions(page.content)) {
      const year = info.year ?? yearInHeading(q.heading);
      if (!year) continue;
      // 分野別（主任技士）の見出し以外に年度は無い。基礎科目は群が違えば別の論点
      const group = page.category === 'pe-first-stage' ? /^[ⅠI]\s*-\s*(\d)\s*-/.exec(q.heading)?.[1] ?? '' : '';
      const civil = civilIndex[page.category];
      const textbooks = civil && new Set((civil.questionToTextbooks[page.dir]?.[`問題-${questionNo(q.heading)}`] ?? []).map((t) => t.slug));
      const cem = page.category === 'pe-comprehensive-management'
        ? keywords[page.slug]?.[/(\d+-\d+)\s*$/.exec(q.heading)?.[1]]?.slugs ?? [] : null;
      questions.push({
        ...q, ...info, year, slug: page.slug, category: page.category, group, textbooks, cem,
        subject: subjectOf(q.stem),
        title: page.category === 'pavement' || page.category === 'building-construction' ? headingTitle(q.heading) : null,
        label: `${examYearLabel(year)}${info.season ? `（${info.season}）` : ''} ${shortHeading(q.heading)}`
          .replace(/年度/, page.category === 'surveyor' ? '年' : '年度'),
      });
    }
  }

  const sameTopic = (a, b) => {
    if (a.family !== b.family || a.group !== b.group) return false;
    const subject = Boolean(a.subject) && a.subject === b.subject;
    if (a.textbooks) return subject && [...a.textbooks].some((t) => b.textbooks.has(t));
    if (a.cem) return subject && a.cem.some((k) => b.cem.includes(k));
    return subject || (Boolean(a.title) && a.title === b.title);
  };

  const byFamily = Map.groupBy(questions, (q) => q.family);
  const newest = (a, b) => (examYearRank(b.year) ?? 0) - (examYearRank(a.year) ?? 0) || a.slug.localeCompare(b.slug);
  for (const list of byFamily.values()) list.sort(newest);

  const out = {};
  const put = (slug, kind, anchor, target) => {
    ((out[slug] ??= {})[kind] ??= {})[anchor] = [target.slug, target.anchor, target.label];
  };
  for (const q of questions) {
    const target = byFamily.get(q.family).find((c) => c.year !== q.year && sameTopic(q, c) && !isSameQuestion(q, c));
    if (target) put(q.slug, 'q', q.anchor, target);
  }
  addTextbookSections(pages, byFamily.get('civil-construction-1:primary') ?? [], put);
  return { pages: out, questionCount: questions.length };
}

// 節の見出しと主題の照合で、論点を区別しない語
const LOOSE = new Set(['工', '工事', '施工', '管理', '施工管理', '方法', '作業', '基本', '特徴', '種類', '留意点', '対策', '一般', '原則', '目的', '品質', '安全', '土木', '建設', 'コンクリート', '構造物', '材料', '機械', '手順', '安全対策', '盛土']);

/** 主題を区別する語に分ける */
export const topicTerms = (subject) => subject.split(/の|及び|と|における|や|,|・|工(?=の|$)/).map((t) => t.replace(/(?:工事|施工|管理|作業|方法)+$/, ''))
  .filter((t) => t.length >= 2 && !LOOSE.has(t));

/** 1級土木の教科書の H2 ごとに、節の見出し（下位を含む）が主題の語をすべて持ち、H2 もその 1 語を持つ過去問を 1 問。3 問の部品がある節には重ねない */
function addTextbookSections(pages, exams, put) {
  const index = readJson(REPO_ROOT, 'src/config/civil-exam-textbook-index.json').questionToTextbooks;
  for (const page of pages) {
    if (page.category !== 'civil-construction-1' || !page.dir.startsWith('textbook-')) continue;
    const headings = extractHeadings(page.content, { minLevel: 2 });
    const candidates = exams.filter((q) => q.subject
      && index[q.slug.slice(page.category.length + 1)]?.[`問題-${questionNo(q.heading)}`]?.some((t) => t.slug === page.dir));
    const sections = page.content.split(/^(?=##\s)/m).filter((s) => /^##\s/.test(s));
    const used = new Set();
    let at = 0;
    for (const h of headings) {
      if (h.level !== 2) continue;
      const body = sections[at++];
      if (h.text === '参考資料' || body.includes('<TopicQuiz')) continue;
      const titles = plain([...body.matchAll(/^#{2,6}\s+(.+)$/gm)].map((m) => m[1]).join('/'));
      let best = null;
      for (const q of candidates) {
        const terms = topicTerms(q.subject);
        // 下位見出しだけの一致は節の主題でない（寒中コンクリートの節の「運搬・打込み」など）ので、1 語は H2 に要る
        if (used.has(q) || !terms.every((t) => titles.includes(t)) || !terms.some((t) => plain(h.text).includes(t))) continue;
        const weight = terms.join('').length;
        if (!best || weight > best.weight) best = { q, weight };
      }
      if (best) { used.add(best.q); put(page.slug, 's', h.id, best.q); }
    }
  }
}

if (isCliEntry(import.meta.url)) {
  const { pages, questionCount } = buildSameTopicLinks();
  const count = (kind) => Object.values(pages).reduce((n, p) => n + Object.keys(p[kind] ?? {}).length, 0);
  if (!questionCount || !count('q')) throw new Error(`同じ論点のリンクが作れない（設問 ${questionCount}・リンク ${count('q')}）`);
  const written = writeJsonIfChanged(OUT, { pages });
  console.log(`same-topic-links: 設問 ${questionCount} 中 ${count('q')} 問、教科書の節 ${count('s')} 件（${written ? 'Written' : 'Unchanged'}）`);
}
