#!/usr/bin/env node
// 国土交通省「土木工事共通仕様書（案）」の HTML 版を取得し、章記事（mlit/common）と manifest を作る。--fetch で取得（間隔 0.5 秒・取得済みは飛ばす）、無印は取得済みの HTML から生成だけ。
// 罠: 原本 HTML は .tmp/standards/mlit-common/ に置く（Git 管理外）。出典の一覧と各ページの sha256 は content/sources/standards/mlit/common/manifest.json に残す。図は webp にして content/site/standards-articles/mlit/common/img/（main で R2 へ同期）。
/**
 * build-mlit-common.mjs
 * ---------------------------------------------------------------------------
 * なぜ要るか（2026-12-03）: 共通仕様書は国交省が定め、各地方整備局はそれをそのまま載せるか訂正・追加を足すだけ。
 * 近畿版（PDF の読み取り）を基準にしていたので、国交省の HTML 版を正本として取り込む。読み取りの規則は
 * scripts/lib/standards-mlit-html.mjs。出力の書式は既存の章記事（build-standard-articles.mjs）と同じ。
 *
 * 使い方:
 *   npm run standards:mlit-common -- --fetch   # 目次 → 節ページ 404 本 → 図を取得して生成
 *   npm run standards:mlit-common              # 取得済みの HTML から生成だけ
 *
 * 出力:
 *   content/site/standards-articles/mlit/common/chapters/{編-章}.md・manifest.json・img/*.webp
 *   content/sources/standards/mlit/common/manifest.json（出典 URL・取得日時・各ページの sha256）
 * 照合: 生成の最後に条の数・表・図の数を出す。条が 0 なら exit 1（検査不成立）。
 * ---------------------------------------------------------------------------
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import sharp from 'sharp';
import { REPO_ROOT } from '../lib/repository-paths.mjs';
import { datasetPath } from '../lib/datasets.mjs';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { writeMdxFile } from '../lib/mdx-io.mjs';
import { sleep } from '../lib/sleep.mjs';
import { chouonRepairer } from '../lib/standards-print-artifacts.mjs';
import {
  cleanText, escapeMarkdown, parseSectionPage, renderSectionMarkdown, splitNumberedHeading, splitSectionHeading, tableToGfm,
} from '../lib/standards-mlit-html.mjs';

export const MLIT_COMMON_BASE = 'https://www.mlit.go.jp/tec/r08dobokukoujikyoutsuusiyousyo/';
const BOOKS = ['01', '02', '03', '06', '07', '08', '09', '10'];
const CACHE = join(REPO_ROOT, '.tmp', 'standards', 'mlit-common');
const OUT = join(REPO_ROOT, 'content', 'site', 'standards-articles', 'mlit', 'common');
const SOURCES = join(REPO_ROOT, 'content', 'sources', 'standards', 'mlit', 'common');
const CONFIG = JSON.parse(readFileSync(join(REPO_ROOT, datasetPath('config.standards-structure')), 'utf8'));
const SPLIT_BYTES = CONFIG.sectionPages?.minOutputBytes ?? Infinity;
// 索引に載せるのは設定 canonical.commonAgencyId の共通仕様書だけ（src/lib/standards.ts の isStandardPartIndexable と同じ）
const CANONICAL = CONFIG.canonical?.commonAgencyId === 'mlit';
const sha256 = (value) => createHash('sha256').update(value).digest('hex');

const args = parseCliArgs({ fetch: { type: 'boolean' } });

function curl(url, file) {
  const r = spawnSync('curl', ['-sS', '-f', '-m', '60', '--ssl-no-revoke', '-A', 'Mozilla/5.0 (doboku-note standards library)', '-o', file, url], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`取得に失敗: ${url} ${r.stderr}`);
}

async function fetchIfMissing(name) {
  const file = join(CACHE, name);
  if (existsSync(file)) return file;
  if (!args.fetch) throw new Error(`未取得: ${name}（--fetch で取得する）`);
  mkdirSync(join(file, '..'), { recursive: true });
  curl(new URL(name, MLIT_COMMON_BASE).href, file);
  await sleep(500);
  return file;
}

/** 編の目次ページから、編の題名・章の題名・節ページの一覧を取る */
function readBook(html, book) {
  const title = cleanText(/<h1 id="page-title">([^<]+)<\/h1>/u.exec(html)?.[1] ?? '');
  const chapterTitles = new Map();
  for (const m of html.matchAll(new RegExp(`href="\\./honbun${book}_syo(\\d+)\\.html">([^<]+)`, 'gu'))) {
    if (!chapterTitles.has(m[1])) chapterTitles.set(m[1], cleanText(m[2]));
  }
  const pages = [...new Set([...html.matchAll(new RegExp(`honbun${book}_syo\\d+_setsu\\d+\\.html`, 'gu'))].map((m) => m[0]))];
  return { title, chapterTitles, pages };
}

const bookTitleOf = (title) => cleanText(title).replace(/^第\d+編\s*/u, '');
const chapterTitleOf = (title) => cleanText(title).replace(/^第\d+章\s*/u, '');

/**
 * catalog.json に国交省版（mlit/common）を載せる・更新する。PDF ではないので pages・parts は 0／空で、
 * sourceKind: 'html' で区別する。totals と機関の集計も合わせて直す。
 */
function upsertCatalog({ sourcePages, manifestChapters }) {
  const path = join(REPO_ROOT, 'content', 'site', 'standards-library', 'catalog.json');
  const catalog = JSON.parse(readFileSync(path, 'utf8'));
  const markdownBytes = manifestChapters.reduce((sum, chapter) => sum + chapter.outputBytes, 0);
  const entry = {
    agencyId: 'mlit',
    agencyName: '国土交通省',
    documentId: 'common',
    role: 'common',
    title: '土木工事共通仕様書（案）令和8年3月',
    landing: MLIT_COMMON_BASE,
    sourceUrl: MLIT_COMMON_BASE,
    sourceKind: 'html',
    sourceSha256: sha256(sourcePages.map((page) => `${page.file}:${page.sha256}`).join('\n')),
    sourceBytes: 0,
    pages: 0,
    partCount: 0,
    markdownBytes,
    replacementCharacters: 0,
    visualReviewedPages: 0,
    pendingVisualPages: 0,
    edition: '令和8年3月',
    sourceFile: null,
    parts: [],
    unreadableRanges: [],
  };
  const index = catalog.documents.findIndex((doc) => doc.agencyId === 'mlit' && doc.documentId === 'common');
  if (index >= 0) catalog.documents[index] = entry;
  else catalog.documents.splice(catalog.documents.findIndex((doc) => doc.agencyId === 'mlit'), 0, entry);
  const docs = catalog.documents;
  const agency = catalog.agencies.find((a) => a.agencyId === 'mlit');
  const mine = docs.filter((doc) => doc.agencyId === 'mlit');
  agency.documentCount = mine.length;
  catalog.totals.documents = docs.length;
  catalog.totals.markdownBytes = docs.reduce((sum, doc) => sum + (doc.markdownBytes ?? 0), 0);
  writeFileSync(path, `${JSON.stringify(catalog, null, 2)}\n`);
}

async function main() {
  mkdirSync(CACHE, { recursive: true });
  const sourcePages = [];
  const chapters = [];
  const images = new Map();
  let articleCount = 0;
  let tableCount = 0;

  for (const book of BOOKS) {
    const bookFile = await fetchIfMissing(`honbun${book}.html`);
    const bookHtml = readFileSync(bookFile, 'utf8');
    const { title: bookHeading, chapterTitles, pages } = readBook(bookHtml, book);
    sourcePages.push({ file: `honbun${book}.html`, sha256: sha256(bookHtml) });
    const byChapter = new Map();
    for (const page of pages) {
      const [, syo] = /_syo(\d+)_/u.exec(page);
      if (!byChapter.has(syo)) byChapter.set(syo, []);
      byChapter.get(syo).push(page);
    }
    for (const [syo, chapterPages] of [...byChapter].sort((a, b) => Number(a[0]) - Number(b[0]))) {
      const bookNumber = Number(book);
      const chapterNumber = Number(syo);
      const chapterId = `${bookNumber}-${chapterNumber}`;
      const sections = [];
      const parts = [];
      for (const page of chapterPages.sort((a, b) => Number(/setsu(\d+)/u.exec(a)[1]) - Number(/setsu(\d+)/u.exec(b)[1]))) {
        const file = await fetchIfMissing(page);
        const html = readFileSync(file, 'utf8');
        sourcePages.push({ file: page, sha256: sha256(html) });
        const parsed = parseSectionPage(html);
        for (const block of parsed.blocks) {
          if ((block.type === 'figure' || block.type === 'formula') && block.image) images.set(block.image.src, block);
          if (block.type === 'table') tableCount += 1;
        }
        const heading = splitSectionHeading(parsed.section.headingText);
        const articles = parsed.blocks.filter((b) => b.type === 'jyo').map((b) => {
          const a = splitNumberedHeading(b.headingText);
          return { number: a.number, title: a.title, headingText: a.headingText, page: 0, sourceUrl: new URL(`${page}#jyo-${a.number}`, MLIT_COMMON_BASE).href };
        });
        articleCount += articles.length;
        sections.push({ number: heading.number, title: heading.title, headingText: heading.headingText, firstPage: 0, lastPage: 0, sourceUrl: new URL(page, MLIT_COMMON_BASE).href, articles });
        parts.push({ parsed, page });
      }
      chapters.push({ chapterId, bookNumber, bookTitle: bookTitleOf(bookHeading), chapterNumber, chapterTitle: chapterTitleOf(chapterTitles.get(syo) ?? ''), sections, parts });
    }
  }

  // 図・式: 取得して webp にする
  rmSync(join(OUT, 'img'), { recursive: true, force: true });
  mkdirSync(join(OUT, 'img'), { recursive: true });
  const imageInfo = new Map();
  for (const [src, block] of images) {
    const name = src.replace(/^\.\//u, '');
    const file = await fetchIfMissing(name);
    const out = `${(block.id ?? name.replace(/^img\/|\.[a-z]+$/giu, '')).replace(/[^\w-]/gu, '-')}.webp`;
    const info = await sharp(readFileSync(file)).webp({ quality: 85 }).toFile(join(OUT, 'img', out));
    imageInfo.set(src, { src: `/posts/standards-articles/mlit/common/img/${out}`, width: info.width, height: info.height });
  }

  // 章記事と manifest
  rmSync(join(OUT, 'chapters'), { recursive: true, force: true });
  mkdirSync(join(OUT, 'chapters'), { recursive: true });
  const header = '{/* 自動生成: scripts/standards/build-mlit-common.mjs。直接編集しない。\n    原典は国土交通省「土木工事共通仕様書（案）」の HTML 版（' + MLIT_COMMON_BASE + '）。 */}\n\n';
  const bodies = chapters.map((chapter) => chapter.parts.map(({ parsed }) => renderSectionMarkdown(parsed, { imageSrc: (block) => imageInfo.get(block.image.src) ?? null })).join('\n'));
  // 原本の HTML にも長音「ー」を横棒で打った語がある（各整備局の PDF 版と同じ規則で直す・DN-1564）
  const repairChouon = chouonRepairer(bodies);
  const manifestChapters = chapters.map((chapter, index) => {
    const body = repairChouon(bodies[index]);
    const markdown = `${header}${body.replace(/\n{3,}/gu, '\n\n').trimEnd()}\n`;
    const file = `chapters/${chapter.chapterId}.md`;
    writeMdxFile(join(OUT, file), markdown);
    const outputBytes = Buffer.byteLength(markdown, 'utf8');
    return {
      chapterId: chapter.chapterId,
      title: `第${chapter.bookNumber}編 ${chapter.bookTitle} 第${chapter.chapterNumber}章 ${chapter.chapterTitle}`,
      bookNumber: chapter.bookNumber,
      bookTitle: chapter.bookTitle,
      chapterNumber: chapter.chapterNumber,
      chapterTitle: chapter.chapterTitle,
      file,
      firstPage: 0,
      lastPage: 0,
      sourceParts: [],
      sourcePages: [],
      sourceUrls: chapter.sections.map((s) => s.sourceUrl),
      sourceSha256: sha256(chapter.parts.map(({ page }) => page).join('\n')),
      outputSha256: sha256(markdown),
      outputBytes,
      splitBySection: chapter.sections.length >= 2 && outputBytes >= SPLIT_BYTES,
      sections: chapter.sections,
      stats: { sections: chapter.sections.length, articles: chapter.sections.reduce((n, s) => n + s.articles.length, 0) },
      indexable: CANONICAL,
      duplicateOf: null,
      reviewStatus: 'clean',
    };
  });
  const manifest = {
    version: 1,
    generator: 'scripts/standards/build-mlit-common.mjs',
    agencyId: 'mlit',
    agencyName: '国土交通省',
    documentId: 'common',
    documentTitle: '土木工事共通仕様書（案）令和8年3月',
    documentRole: 'common',
    source: { kind: 'html', url: MLIT_COMMON_BASE },
    indexable: CANONICAL,
    indexableReason: CANONICAL ? 'canonical' : `canonical-common=${CONFIG.canonical.commonAgencyId}`,
    duplicateOf: null,
    chapters: manifestChapters,
  };
  writeFileSync(join(OUT, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  mkdirSync(SOURCES, { recursive: true });
  writeFileSync(join(SOURCES, 'manifest.json'), `${JSON.stringify({ source: MLIT_COMMON_BASE, pages: sourcePages, images: [...imageInfo.keys()] }, null, 2)}\n`);

  // 表の欠けの検査: 原本の表のセルの文字がすべて、生成した表のどこかに入っているか（機械で決まるのでモデルに回さない）
  let checkedCells = 0;
  const missing = [];
  for (const chapter of chapters) {
    for (const { parsed, page } of chapter.parts) {
      for (const block of parsed.blocks.filter((b) => b.type === 'table')) {
        const gfm = tableToGfm(block);
        for (const cell of new Set(block.rows.flat().filter(Boolean))) {
          checkedCells += 1;
          if (!gfm.includes(escapeMarkdown(cell, { inTable: true }))) missing.push(`${page} ${block.caption}: ${cell.slice(0, 30)}`);
        }
      }
    }
  }
  console.log(`[mlit-common] 表のセル ${checkedCells} 件を照合 / 欠け ${missing.length} 件`);
  if (checkedCells === 0 || missing.length > 0) {
    missing.slice(0, 10).forEach((line) => console.error(`  欠け: ${line}`));
    process.exit(1);
  }

  upsertCatalog({ sourcePages, manifestChapters });

  console.log(`[mlit-common] 編 ${BOOKS.length}・章 ${manifestChapters.length}・節ページ ${sourcePages.length - BOOKS.length}・条 ${articleCount}・表 ${tableCount}・図と式 ${imageInfo.size}`);
  if (articleCount === 0) { console.error('[mlit-common] 条が 0 件（検査不成立）'); process.exit(1); }
}

await main();
