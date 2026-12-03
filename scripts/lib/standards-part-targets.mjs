/**
 * 基準類の逐語ページ（/standards/{agency}/{document}/part-NN）の行き先（2026-10-26 に公開をやめた）。
 *
 * 逐語ページは原本をページ単位で文字起こしした照合用で、利用者には章・節ページと文書ページがあれば足りる。
 * 文字起こし（content/site/standards-library/**）はエージェントの照合用に残し、公開 URL だけを外す。
 * 行き先は 1 か所で決め、_redirects（build-public-route-redirects.ts）と記事内リンクの書き換え
 * （rewrite-standard-part-links.mjs）が同じ答えを使う。
 *
 * - 章を構造化した文書: その原本ページを含む章（節ページに分けた章は節）。含む章が無ければ文書ページ
 * - 章の無い文書: 文書ページ
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CHAPTER_BASELINE, chapterHome, mergedChapterDocuments } from '../../src/lib/standards-chapter-merge.mjs';
import { SITE_CONTENT_ROOT } from './repository-paths.mjs';

const CATALOG = join(SITE_CONTENT_ROOT, 'standards-library', 'catalog.json');
const ARTICLES_ROOT = join(SITE_CONTENT_ROOT, 'standards-articles');

/** 逐語ページの URL（#pdf-page-N つきも可）を受ける形 */
export const PART_URL = /\/standards\/([a-z0-9-]+)\/([a-z0-9-]+)\/(part-\d+)(?:#pdf-page-(\d+))?/;

export function loadStandardsLibrary() {
  const catalog = JSON.parse(readFileSync(CATALOG, 'utf8'));
  return catalog.documents.map((document) => {
    const manifestPath = join(ARTICLES_ROOT, document.agencyId, document.documentId, 'manifest.json');
    const chapters = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')).chapters : [];
    return { ...document, chapters };
  });
}

function documentPath(document) {
  return `/standards/${document.agencyId}/${document.documentId}`;
}

/** 新しい形の章・節の URL（/standards/<機関>/<文書>/<編-章>[-<節>]。src/lib/route-paths.ts と同じ形） */
const chapterPath = (home, chapterId) => `${documentPath(home)}/${chapterId}`;
const sectionPath = (home, chapterId, number) => `${chapterPath(home, chapterId)}-${number}`;
/** 2026-12-03 までの形（/chapters/<章>・/chapters/<章>/sections/<節>） */
const legacyChapterPath = (document, chapterId) => `${documentPath(document)}/chapters/${chapterId}`;
const legacySectionPath = (document, chapterId, number) => `${legacyChapterPath(document, chapterId)}/sections/${number}`;

const readComparison = () => JSON.parse(readFileSync(join(ARTICLES_ROOT, 'comparison.json'), 'utf8'));

/**
 * 旧 URL（/chapters/<章>[/sections/<節>]）→ 新しい URL の転送（2026-12-03・国交省版を正本にし URL を番号の形へ）。
 * - 静的: 節ページの全件（<章>-<節> の連結を Cloudflare の placeholder に頼らない）と、違いのある整備局版で
 *   国交省版へまとめる章（北陸・四国・中国の「同じ章」）
 * - 動的: 文書ごと国交省版へまとめる局の章（/standards/<局>/common/chapters/:chapter → 国交省版）と、
 *   それ以外の章の一般形（/standards/:agency/:document/chapters/:chapter → /standards/:agency/:document/:chapter）
 * @returns {{ staticRules: string[], dynamicRules: string[] }}
 */
export function legacyStandardsRedirectRules(library = loadStandardsLibrary(), comparison = readComparison()) {
  const staticRules = [];
  const merged = new Set(mergedChapterDocuments(comparison).map((row) => `${row.agencyId}/${row.documentId}`));
  for (const document of library) {
    if (document.chapters.length === 0) continue;
    const key = `${document.agencyId}/${document.documentId}`;
    for (const chapter of document.chapters) {
      const home = chapterHome(comparison, document.agencyId, document.documentId, chapter.chapterId);
      const moved = home.agencyId !== document.agencyId || home.documentId !== document.documentId;
      if (moved && !merged.has(key)) staticRules.push(`${legacyChapterPath(document, chapter.chapterId)} ${chapterPath(home, chapter.chapterId)} 301`);
      if (!chapter.splitBySection) continue;
      for (const section of chapter.sections) {
        staticRules.push(`${legacySectionPath(document, chapter.chapterId, section.number)} ${sectionPath(home, chapter.chapterId, section.number)} 301`);
      }
    }
  }
  const dynamicRules = [
    ...[...merged].sort().map((key) => `/standards/${key}/chapters/:chapter ${documentPath(CHAPTER_BASELINE)}/:chapter 301`),
    '/standards/:agency/:document/chapters/:chapter /standards/:agency/:document/:chapter 301',
  ];
  return { staticRules, dynamicRules };
}

/** 原本のページ番号 page を含む章（節）のパス。無ければ文書ページ */
export function standardPageTarget(document, page, comparison = readComparison()) {
  const chapter = document.chapters.find((entry) => entry.firstPage <= page && page <= entry.lastPage);
  if (!chapter) return documentPath(document);
  const home = chapterHome(comparison, document.agencyId, document.documentId, chapter.chapterId);
  if (!chapter.splitBySection) return chapterPath(home, chapter.chapterId);
  const section = chapter.sections.find((entry) => entry.firstPage <= page && page <= entry.lastPage);
  return section ? sectionPath(home, chapter.chapterId, section.number) : chapterPath(home, chapter.chapterId);
}

/**
 * 逐語ページ 1 件の行き先。page を渡せばそのページ（#pdf-page-N）、無ければ分冊の先頭ページで決める。
 * 文書・分冊が台帳に無ければ null（呼び出し側が「解決できない」として扱う）。
 */
export function standardPartTarget(library, agencyId, documentId, partSlug, page) {
  const document = library.find((entry) => entry.agencyId === agencyId && entry.documentId === documentId);
  const part = document?.parts.find((entry) => entry.slug === partSlug);
  if (!document || !part) return null;
  return standardPageTarget(document, page ?? part.firstPage);
}

/**
 * _redirects の行。全分冊を 1 件ずつ静的ルールで書く（280 本・Cloudflare Pages の上限は静的 2,000・動的 100）。
 * 動的ルール（splat・placeholder）でまとめると、章のある文書の分冊を書き漏らしたとき黙って文書ページへ流れるので使わない。
 * 章のある文書は分冊の先頭ページを含む章・節へ、章の無い文書は文書ページへ。
 */
export function standardPartRedirectRules(library = loadStandardsLibrary()) {
  const comparison = readComparison();
  return library.flatMap((document) =>
    document.parts.map((part) => `${documentPath(document)}/${part.slug} ${standardPageTarget(document, part.firstPage, comparison)} 301`),
  );
}

/** 2026-10-26 の初版が出した動的ルール（文書ごとの splat と placeholder 1 本）。入力の動的ルールとして数え直さない */
export function isGeneratedPartRule(line) {
  const trimmed = String(line).trim().replace(/\s+/g, ' ');
  return trimmed === '/standards/:agency/:document/part-* /standards/:agency/:document 301'
    || /^\/standards\/[a-z0-9-]+\/[a-z0-9-]+\/part-\* \/standards\/[a-z0-9-]+\/[a-z0-9-]+ 301$/.test(trimmed);
}
