#!/usr/bin/env node
/**
 * check-standards-links — content/site の MDX から共通仕様書のページ（/standards/…）へのリンク先が実在するかを止める（DN-0879）。
 *
 * なぜ要るか: 過去問の解説から正誤の根拠になる条へ結ぶ（例: /standards/mlit/common/3-2-6#3-2-6-12）。2026-12-03 に URL を番号の形へ変えた。
 * 章番号・節番号・条番号は共通仕様書の毎年の改定で変わり、章記事は生成物なので作り直すとリンクだけが黙って切れる。
 * 既存の内部リンク検査（check-links）は /standards の独自ページを対象外にしているので、ここで見る。
 *
 * 判定（サイトのルートと同じ真実源を読む）:
 *   - /standards・/standards/compare・/standards/data … 静的ページ
 *   - /standards/{agency}・/standards/{agency}/{document} … catalog.json（src/lib/standards.ts と同じ）
 *   - …/{編-章} … 文書が catalog にあり、manifest に章があり、その章のページがその文書にある（国交省版へまとめた章は国交省版へ結ぶ）
 *   - …/{編-章-節} … 章が splitBySection で、その節がある（節ページの generateStaticParams と同じ）
 *   - #アンカー … そのページに出る本文の見出しの ID（src/lib/heading-id.mjs・節ページは standards-section-split.mjs で切り出す）。
 *     節ページに分けた章の章ページは節の一覧だけなので、条のアンカーは付けられない
 *
 * あわせて「この条文を使う過去問」の台帳（config/standards-exam-links.json）を逆向きに照合する:
 *   - 過去問が公開中で、設問の該当の選択肢の解説から同じ条へリンクしている
 *   - 条の項があり、根拠の文言（evidence）が項の本文に残っている（改定で変わったら、設問と記事を読み直す）
 *   - 過去問の解説から条へのリンクは、すべて台帳の entries か、理由つきの held にある
 *
 * 出力: 走査した MDX の数・/standards リンクを持つファイル数・リンク数・検査したリンク数。
 * 終了コード: 0 = 全リンク実在 / 1 = リンク切れ・台帳との食い違いあり、または /standards リンクを 1 本も見つけられない（検査不成立）
 */
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { REPO_ROOT, SITE_CONTENT_ROOT } from '../lib/repository-paths.mjs';
import { datasetPath } from '../lib/datasets.mjs';
import { listSiteMdx } from '../lib/mdx-files.mjs';
import { isCliEntry } from '../lib/cli-run.mjs';
import { extractHeadings } from '../../src/lib/heading-id.mjs';
import { splitChapterBySection, sectionPageMarkdown } from '../../src/lib/standards-section-split.mjs';
import { withStandardHeadingIds } from '../../src/lib/standards-heading-ids.mjs';
import { chapterHome } from '../../src/lib/standards-chapter-merge.mjs';
import { examLinkKey, examQuestionSections, standardArticleItems } from '../../src/lib/standards-exam-links.mjs';

const ARTICLES_ROOT = join(SITE_CONTENT_ROOT, 'standards-articles');
const CATALOG_PATH = join(SITE_CONTENT_ROOT, 'standards-library', 'catalog.json');
const EXAM_LINKS_PATH = join(REPO_ROOT, datasetPath('config.standards-exam-links'));
const STATIC_PAGES = new Set(['/standards', '/standards/compare', '/standards/data']);

/** Markdown リンク・JSX の href から /standards のリンクを行番号つきで抜く（コードブロックの中は除く）。 */
export function extractStandardsLinks(content) {
  const links = [];
  const re = /(?:\]\(|href=["'{]{1,2})((?:https?:\/\/(?:www\.)?doboku-note\.com)?\/standards(?:[/#?][^)\s"'}]*)?)(?=[)\s"'}]|$)/g;
  let fenced = false;
  content.split('\n').forEach((line, i) => {
    if (/^\s*(`{3,}|~{3,})/.test(line)) {
      fenced = !fenced;
      return;
    }
    if (fenced) return;
    for (const m of line.matchAll(re)) links.push({ href: m[1], line: i + 1 });
  });
  return links;
}

/** ページ本文の Markdown から、サイトが付ける見出し ID の集合を作る。 */
export function headingIdSet(markdown, chapterId) {
  // 番号の ID（#3-2-6-3）と、旧 ID（日本語を含む・見出しの前に空のアンカーで残す）の両方
  const headings = extractHeadings(markdown, { minLevel: 1, maxLevel: 6 });
  return new Set([...headings.map((h) => h.id), ...withStandardHeadingIds(headings, chapterId).map((h) => h.id)]);
}

/**
 * /standards のリンク 1 本を判定する。
 * @param {string} href
 * @param {{ hasDocument: (a: string, d: string) => boolean, hasAgency: (a: string) => boolean,
 *           manifest: (a: string, d: string) => any, chapterMarkdown: (a: string, d: string, chapter: any) => string }} source
 * @returns {{ ok: true } | { ok: false, reason: string }}
 */
export function resolveStandardsHref(href, source) {
  const noOrigin = href.replace(/^https?:\/\/(www\.)?doboku-note\.com/i, '');
  const [pathAndQuery, rawAnchor] = noOrigin.split('#');
  const path = pathAndQuery.split('?')[0].replace(/\/+$/, '') || '/';
  let anchor = null;
  if (rawAnchor) {
    try {
      anchor = decodeURIComponent(rawAnchor);
    } catch {
      return { ok: false, reason: `アンカーを読めない（#${rawAnchor}）` };
    }
  }
  if (STATIC_PAGES.has(path)) return anchor ? { ok: false, reason: '静的ページのアンカーは検査できない形' } : { ok: true };

  const parts = path.split('/').slice(2); // ['', 'standards', ...]
  const [agency, document, part, ...rest] = parts;
  if (parts.length === 1) return source.hasAgency(agency) ? (anchor ? { ok: false, reason: '機関ページのアンカーは検査できない形' } : { ok: true }) : { ok: false, reason: `機関 ${agency} が catalog に無い` };
  if (!source.hasDocument(agency, document)) return { ok: false, reason: `文書 ${agency}/${document} が catalog に無い` };
  if (parts.length === 2) return anchor ? { ok: false, reason: '文書ページのアンカーは検査できない形' } : { ok: true };
  const shape = /^(\d+-\d+)(?:-(\d+))?$/u.exec(part ?? '');
  if (!shape || rest.length) return { ok: false, reason: `サイトに無い URL の形（${path}。章は /{編-章}、節は /{編-章-節}）` };
  const [, chapterId, sectionNo] = shape;
  const manifest = source.manifest(agency, document);
  const chapter = manifest?.chapters?.find((c) => c.chapterId === chapterId);
  if (!chapter) return { ok: false, reason: `章 ${chapterId} が ${agency}/${document} の manifest に無い` };
  const home = source.comparison ? chapterHome(source.comparison, agency, document, chapterId) : { agencyId: agency, documentId: document };
  if (home.agencyId !== agency || home.documentId !== document) {
    return { ok: false, reason: `章 ${chapterId} は国交省版と同じなので ${home.agencyId}/${home.documentId} の章へ結ぶ（このページは転送になる）` };
  }

  let pageMarkdown;
  if (sectionNo !== undefined) {
    if (!chapter.splitBySection) return { ok: false, reason: `章 ${chapterId} は節ページに分けていない（章ページへ結ぶ）` };
    const number = Number(sectionNo);
    const section = splitChapterBySection(source.chapterMarkdown(agency, document, chapter)).sections.find((s) => s.number === number);
    if (!section || !chapter.sections?.some((s) => s.number === number)) return { ok: false, reason: `章 ${chapterId} に第${sectionNo}節が無い` };
    if (!anchor) return { ok: true };
    pageMarkdown = sectionPageMarkdown(section.lines);
  } else {
    if (!anchor) return { ok: true };
    if (chapter.splitBySection) return { ok: false, reason: `章 ${chapterId} の章ページは節の一覧だけ（条へは /{編-章-節} のページで結ぶ）` };
    pageMarkdown = source.chapterMarkdown(agency, document, chapter);
  }
  return headingIdSet(pageMarkdown, chapterId).has(anchor) ? { ok: true } : { ok: false, reason: `見出しの ID #${anchor} がページに無い（改定で条番号・題名が変わった可能性）` };
}

/** リポジトリの catalog・manifest・章記事を読む source。 */
export function repositorySource() {
  const catalog = JSON.parse(readFileSync(CATALOG_PATH, 'utf8'));
  const docs = new Set(catalog.documents.map((d) => `${d.agencyId}/${d.documentId}`));
  const agencies = new Set(catalog.documents.map((d) => d.agencyId));
  const manifests = new Map();
  const chapters = new Map();
  return {
    comparison: JSON.parse(readFileSync(join(ARTICLES_ROOT, 'comparison.json'), 'utf8')),
    hasAgency: (a) => agencies.has(a),
    hasDocument: (a, d) => docs.has(`${a}/${d}`),
    manifest(a, d) {
      const key = `${a}/${d}`;
      if (!manifests.has(key)) {
        const file = join(ARTICLES_ROOT, a, d, 'manifest.json');
        manifests.set(key, existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null);
      }
      return manifests.get(key);
    },
    chapterMarkdown(a, d, chapter) {
      const file = join(ARTICLES_ROOT, a, d, chapter.file);
      if (!chapters.has(file)) chapters.set(file, readFileSync(file, 'utf8'));
      return chapters.get(file);
    },
  };
}

/** content/site の MDX（章記事そのものを除く）を走査して判定する。 */
export function auditStandardsLinks({ files = listSiteMdx(), source = repositorySource() } = {}) {
  const broken = [];
  let filesWithLinks = 0;
  let links = 0;
  let checked = 0;
  const scanned = files.filter((f) => !relative(SITE_CONTENT_ROOT, f).startsWith('standards-articles'));
  for (const file of scanned) {
    const found = extractStandardsLinks(readFileSync(file, 'utf8'));
    if (!found.length) continue;
    filesWithLinks++;
    for (const link of found) {
      links++;
      const r = resolveStandardsHref(link.href, source);
      checked++;
      if (!r.ok) broken.push({ file: relative(REPO_ROOT, file).replace(/\\/g, '/'), ...link, reason: r.reason });
    }
  }
  return { scanned: scanned.length, filesWithLinks, links, checked, broken };
}

/** 過去問の設問の解説にある、文書 document の条へのリンクを { question, choice, article } で返す。 */
export function examClauseLinks(mdx, document) {
  const found = [];
  for (const [question, body] of examQuestionSections(mdx)) {
    for (const line of body.split('\n')) {
      const choice = /^(\d+)\. /u.exec(line);
      for (const { href } of extractStandardsLinks(line)) {
        const target = /\/standards\/([^/]+\/[^/]+)\/[^#]+#(\d+-\d+-\d+-\d+)/u.exec(href);
        if (target && target[1] === document) found.push({ question, choice: choice ? Number(choice[1]) : null, article: target[2] });
      }
    }
  }
  return found;
}

/**
 * 「この条文を使う過去問」の台帳を、過去問の MDX（docs: slug → 本文）と条の本文に照合する。
 * @returns {{ checked: number, held: number, examLinks: number, problems: string[] }}
 */
export function auditExamLinks({ ledger, docs, source }) {
  const problems = [];
  const [agency, document] = ledger.document.split('/');
  const itemsByChapter = new Map();
  const itemsOf = (article) => {
    const chapterId = article.split('-').slice(0, 2).join('-');
    if (!itemsByChapter.has(chapterId)) {
      const chapter = source.manifest(agency, document)?.chapters?.find((c) => c.chapterId === chapterId);
      const items = chapter ? standardArticleItems(source.chapterMarkdown(agency, document, chapter)) : [];
      itemsByChapter.set(chapterId, new Map(items.map((entry) => [examLinkKey(entry.article, entry.item), entry.text])));
    }
    return itemsByChapter.get(chapterId);
  };
  const pairKey = (doc, link) => `${doc} No.${link.question} 選択肢${link.choice} → ${link.article}`;
  const actual = new Set();
  for (const [slug, mdx] of docs) for (const link of examClauseLinks(mdx, ledger.document)) actual.add(pairKey(slug, link));

  const listed = new Set();
  for (const entry of [...ledger.entries, ...ledger.held]) {
    const key = pairKey(entry.doc, entry);
    if (listed.has(key)) problems.push(`${key}: 台帳に 2 回ある`);
    listed.add(key);
  }
  for (const entry of ledger.held) if (!entry.reason) problems.push(`${pairKey(entry.doc, entry)}: held の理由（reason）が空`);
  for (const entry of ledger.entries) {
    const key = pairKey(entry.doc, entry);
    const mdx = docs.get(entry.doc);
    if (!mdx) {
      problems.push(`${key}: 過去問の記事が無い`);
      continue;
    }
    if (!/^published: true\s*$/mu.test(mdx)) problems.push(`${key}: 過去問が公開中でない`);
    if (!examQuestionSections(mdx).has(entry.question)) problems.push(`${key}: 設問の見出しが無い`);
    else if (!actual.has(key)) problems.push(`${key}: 解説の選択肢から条へ戻るリンクが無い`);
    const text = itemsOf(entry.article).get(examLinkKey(entry.article, entry.item));
    if (text === undefined) problems.push(`${key}: 条に第${entry.item}項が無い（改定で番号が変わったか削除された）`);
    else if (!entry.evidence || !text.includes(entry.evidence)) problems.push(`${key}: 第${entry.item}項に根拠の文言「${entry.evidence ?? ''}」が無い（改定で本文が変わった。設問の解説と実務記事を読み直す）`);
  }
  for (const key of actual) if (!listed.has(key)) problems.push(`${key}: 台帳に無い（条の本文と照合して entries へ、結ばないなら理由つきで held へ）`);
  return { checked: ledger.entries.length, held: ledger.held.length, examLinks: actual.size, problems };
}

/** リポジトリの台帳と過去問を読む。 */
export function repositoryExamLinks() {
  const docs = new Map();
  for (const file of listSiteMdx({ articleOnly: true })) {
    const mdx = readFileSync(file, 'utf8');
    if (/^## +問題 No\.\d+/mu.test(mdx)) docs.set(relative(SITE_CONTENT_ROOT, dirname(file)).replace(/[\\/]/g, '-'), mdx);
  }
  return { ledger: JSON.parse(readFileSync(EXAM_LINKS_PATH, 'utf8')), docs };
}

if (isCliEntry(import.meta.url)) {
  const r = auditStandardsLinks();
  console.log(`共通仕様書へのリンク検査: MDX ${r.scanned} 本を走査 / /standards リンクを持つファイル ${r.filesWithLinks} 本 / リンク ${r.links} 本 / 検査 ${r.checked} 本 / 切れ ${r.broken.length} 本`);
  if (r.links === 0) {
    console.error('検査不成立: /standards へのリンクを 1 本も見つけられない（過去問の解説には根拠の条へのリンクがあるはず。抽出の正規表現か走査範囲が壊れている）');
    process.exitCode = 1;
  } else if (r.broken.length) {
    for (const b of r.broken) console.error(`  ${b.file}:${b.line} ${b.href}\n    → ${b.reason}`);
    console.error('\nリンク先の章・節・条が改定で変わったときは、章記事（content/site/standards-articles/）を読んで同じ論点の条へ張り替える。');
    process.exitCode = 1;
  } else {
    console.log('OK: すべてのリンク先が実在する');
  }
  const { ledger, docs } = repositoryExamLinks();
  const exam = auditExamLinks({ ledger, docs, source: repositorySource() });
  console.log(`この条文を使う過去問: 設問形式の記事 ${docs.size} 本 / 解説から条へのリンク ${exam.examLinks} 組 / 台帳 ${exam.checked} 組を検査・保留 ${exam.held} 組 / 食い違い ${exam.problems.length} 件`);
  if (exam.checked === 0) {
    console.error('検査不成立: 「この条文を使う過去問」の台帳の entries が 0 組');
    process.exitCode = 1;
  } else if (exam.problems.length) {
    for (const problem of exam.problems) console.error(`  ${problem}`);
    process.exitCode = 1;
  }
}
