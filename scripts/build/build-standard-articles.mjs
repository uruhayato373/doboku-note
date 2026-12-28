#!/usr/bin/env node
/**
 * build-standard-articles.mjs — 逐語文字起こし（レイヤー1）から構造化章記事（レイヤー2）を生成する。
 *
 *   入力 content/site/standards-library/{agency}/{document}/part-*.md   ← 不変・原典照合用
 *   出力 content/site/standards-articles/{agency}/{document}/manifest.json
 *        content/site/standards-articles/{agency}/{document}/chapters/{chapterId}.md
 *        chapters/{chapterId}.grouped.json（文書設定 tableLayout=grouped の表示本文・検索全文）
 * 正規 Markdown は照合・配布用として保ち、表示の列の削減で原文を失わないようにする。
 *
 * 章は part（PDF 50 ページ単位）ではなく**柱（running header）が示す編・章**で切る。part 境界を
 * またぐ章があるため、全 part を PDF ページ順に結合してから解析する（scripts/lib/standards-structure.mjs）。
 *
 * 表は**可逆に復元できるものだけ** GFM にする（scripts/lib/standards-table.mjs）。復元後のセルを
 * 連結して空白を除いた文字列が元行と完全一致しなければ採用しない。落ちたものは原文レイアウトの
 * コードブロック＋原本ページリンクで出し、**なぜ GFM にしなかったかの理由を manifest に残す**
 * （黙って諦めた表と、そもそも表を見ていない状態を区別できるようにする）。
 *
 * 使い方:
 *   node scripts/build/build-standard-articles.mjs                # 設定 build.documents を生成
 *   node scripts/build/build-standard-articles.mjs chubu/common   # 対象を明示
 *   node scripts/build/build-standard-articles.mjs --check        # 生成せず解析だけ回して統計を出す
 *
 * npm run build-standard-articles — 公的基準の逐語文字起こし→編・章・節の構造化章記事を生成（`content/site/standards-articles/`。章は PDF 分冊でなく原本の柱・本文中の見出し・設定の目次（`chapterSource`）で編・章に切る。対象と canonical 機関は config/standards-structure.json）
 */

import { createHash } from 'node:crypto';
import { mkdirSync, rmSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeMdxFile } from '../lib/mdx-io.mjs';
import { prepareGroupedTable, projectGroupedChapter, groupedCoverageErrors, groupedArtifact } from '../lib/standards-grouped-tables.mjs';
import { applyTableOverride, tableKey, tryGfmTable, tryStandardsList } from '../lib/standards-table.mjs';
import { DROP_LINE, folioTokens, removePrintArtifacts, splitPageNumbers } from '../lib/standards-print-artifacts.mjs';
import { datasetPath } from '../lib/datasets.mjs';
import { RE_STANDARD_FIGURE_TITLE, figureLookup, insertAnchoredFigures, isFigureCaption, renderFigureImage, tableFiguresOf } from '../lib/standards-figures.mjs';
import { editionDuplicateOf } from '../../src/lib/standards-editions.mjs';
import {
  AMENDMENT_BLOCK_END,
  AMENDMENT_BLOCK_START,
  amendmentChapterOf,
  amendmentScopeByChapter,
  loadAmendmentPages,
  resolveAmendmentEntries,
} from '../lib/standards-amendments.mjs';
import {
  ARTICLES_ROOT,
  analyzeDocument,
  getCatalog,
  loadDocumentPages,
  loadOverrides,
  loadTableOverrides,
  patterns,
  repairLibraryChouon,
  variantsOf,
} from '../lib/standards-structure.mjs';
import { isCliEntry } from '../lib/cli-run.mjs';

const { RE_TABLE_CAPTION, RE_FIGURE_CAPTION } = patterns;
/** 基準類の一覧を持つ節・条の題名（`第2節 適用すべき諸基準`・`1-3-2-1 適用すべき諸基準`） */
const STANDARDS_LIST_SCOPE = /適用すべき諸基準/;

/** 施工管理基準の目次と図は段落の連結前に扱う。原本の文字・ページから識別し、他文書には適用しない。 */
function sekouKanriNodes(chapter) {
  return chapter.nodes.flatMap((node) => {
    if (chapter.chapterId === '1-1' && node.page === 2 && node.title === '構成 工程管理') {
      return [{ ...node, title: '構成' }];
    }
    if (node.type !== 'paragraph') return [node];
    const text = joinWrapped(node.lines);
    if (chapter.chapterId === '1-1' && node.pages.length === 1 && node.pages[0] === 2
      && stripSpacesForMatch(text) === '出来形管理施工管理品質管理（工事写真を含む）') {
      return [{ ...node, type: 'caption', lines: [{ text: '構成図', page: 2 }] }];
    }
    if (chapter.chapterId === '10-1' && isFigureCaption(text)) return [{ ...node, type: 'caption' }];
    if (chapter.chapterId !== '9-1' || node.pages.length !== 1 || node.pages[0] !== 213) return [node];
    // 版面の行を散文として結ぶと「5 … 7 6 … 7 7 …」になる。目次行だけを分け、後続の注記は段落のまま。
    const nodes = [];
    for (const line of node.lines) {
      const toc = /^\s*\d+\s+.+[･]{2,}\s*Ⅱ\s*－\s*\d+\s*$/u.test(line.text);
      if (toc) nodes.push({ ...node, type: 'toc', lines: [line] });
      else if (nodes.at(-1)?.type === 'paragraph') nodes.at(-1).lines.push(line);
      else nodes.push({ ...node, lines: [line] });
    }
    return nodes;
  });
}

const sha256 = (value) => createHash('sha256').update(value, 'utf8').digest('hex');

/**
 * 共通仕様書の章に対する地方の訂正・追加（設定 documents.*.amendments）を章ごとのページへ束ねる。
 *
 * 中国地方整備局版（chugoku/local）は共通仕様書の条ごとの訂正・追加を 5 列の表で並べた文書で、
 * 各ページの先頭に `【第１編 共通編 第１章 総則 関係】` を刷る（1 ページに 2 章を書くこともある:
 * `第１章 築堤・護岸，第３章 樋門・樋管 関係`）。表は版面の列がずれていてテキストから行を組み直せないので、
 * ページ画像から組み直した行（content/sources/standards/amendments/・scripts/standards/standards-amendments.mjs）が
 * 全ページ承認済みなら条ごとに差し込み、そうでなければ章の冒頭にページへの案内だけを出す。
 */
function amendmentPagesOf(catalog, amendments, target) {
  if (!amendments) return null;
  const [agencyId, documentId] = amendments.document.split('/');
  const source = catalog.documents.find((d) => d.agencyId === agencyId && d.documentId === documentId);
  if (!source) throw new Error(`amendments の文書 ${amendments.document} が catalog に無い`);
  const byChapter = amendmentScopeByChapter(loadDocumentPages(source));
  if (byChapter.size === 0) throw new Error(`amendments の文書 ${amendments.document} から【…関係】のページを 1 つも拾えない`);

  // 原本と照合して組み直した行（content/sources/standards/amendments/）。【…関係】のページが全部承認済みのときだけ
  // 章記事へ差し込む（一部だけだとページをまたぐ行が途中で切れる）。そうでなければ案内だけを出す
  const scopePages = [...new Set([...byChapter.values()].flat())].sort((a, b) => a - b);
  const pageFiles = loadAmendmentPages(amendments.document);
  const approved = new Set(pageFiles.filter(({ data }) => data.review?.status === 'approved').map(({ data }) => data.page));
  const complete = scopePages.every((page) => approved.has(page));
  const rowsByChapter = new Map();
  if (complete) {
    const { entries } = resolveAmendmentEntries(pageFiles.filter(({ data }) => scopePages.includes(data.page)));
    for (const entry of entries) {
      const chapterId = amendmentChapterOf(entry);
      rowsByChapter.set(chapterId, [...(rowsByChapter.get(chapterId) ?? []), entry]);
    }
  }
  return { source, target, label: amendments.label, byChapter, rowsByChapter, complete, scopePages: scopePages.length, approvedPages: approved.size };
}

// 原本の逐語ページ（part-NN）は 2026-10-26 に公開をやめた。章記事に原本ページへのリンクを出さない
// （照合はエージェントが content/site/standards-library の文字起こしで行う。行き先は scripts/lib/standards-part-targets.mjs）。
// <SourceRef pages kind /> は表・図の出所ページの目印として残す（サイトは何も描画しない・check-standard-articles が表の区切りと出所を検査する）。

function renderAmendmentNote(amendment, inserted) {
  // 案内も差し込みと同じ目印で囲む（地域差分・読みやすさの検査が本文から除けるように）
  const note = inserted
    ? `> この章の条ごとに、${amendment.label}が定める訂正・追加を差し込んでいます（${amendment.source.title}）。`
    : `> この章には、${amendment.label}が定める訂正・追加があります（${amendment.source.title}）。`;
  return [AMENDMENT_BLOCK_START, '', note, '', AMENDMENT_BLOCK_END].join('\n');
}

/** 訂正・追加の 1 行を引用ブロックにする（欄の文字は原本どおり。枠の文言だけが生成器のもの）。 */
function renderAmendmentRow(row, amendment, { withArticle }) {
  const label = [
    withArticle && row.article ? `${row.article}${row.articleTitle ? ` ${row.articleTitle}` : ''}` : null,
    row.clause ? `項 ${row.clause}` : null,
    row.heading,
  ].filter(Boolean).map((text) => escapeInline(text)).join('｜');
  // 訂正・追加の欄が原本で空欄の行は印を出さない
  const mark = row.kind.trim() ? `〔${escapeInline(row.kind)}〕` : '';
  const blocks = [`**${[mark, label].filter(Boolean).join(' ') || '（欄なし）'}**`];
  const line = (cells) => `| ${cells.map((cell) => escapeInline(cell)).join(' | ')} |`;
  const gfm = ([head, ...rest]) => [line(head), `| ${head.map(() => '---').join(' | ')} |`, ...rest.map(line)].join('\n');
  for (const paragraph of row.body) {
    if (typeof paragraph === 'string') {
      blocks.push(escapeBlockStart(escapeInline(paragraph)));
      continue;
    }
    if (paragraph.figure) {
      // 原本の図（画像）。章記事の img/ に置いた webp を R2 から出す（ArticleImage・/posts/ は R2 のキーと同じ）
      const { file, alt, width, height } = paragraph.figure;
      const src = `/posts/standards-articles/${amendment.target}/img/${file}`;
      blocks.push(`<ArticleImage src="${src}" alt="${alt.replace(/"/g, '&quot;')}" width="${width}" height="${height}" size="medium" />`);
      continue;
    }
    if (paragraph.table) blocks.push(gfm(paragraph.table));
    else if (paragraph.list) blocks.push(paragraph.list.map((item) => `- ${escapeBlockStart(escapeInline(item))}`).join('\n'));
    else if (paragraph.text) blocks.push(escapeBlockStart(escapeInline(paragraph.text)));
    // 原本では画像で、テキスト層に文字が無いものを画像から起こした（照合は文字ではなく画像で行った）
    if (paragraph.source === 'image') blocks.push('（原本では画像。画像から文字を起こしたもの）');
  }
  return blocks.map((block) => block.split('\n').map((line) => `> ${line}`).join('\n')).join('\n>\n');
}

/** 条の直後に置く訂正・追加のまとまり。検査が本文と区別できるよう目印のコメントで囲む。 */
function renderAmendmentBlock(rows, amendment, { heading, withArticle = false }) {
  return [
    AMENDMENT_BLOCK_START,
    '',
    heading,
    '',
    rows.map((row) => renderAmendmentRow(row, amendment, { withArticle })).join('\n\n'),
    '',
    AMENDMENT_BLOCK_END,
  ].join('\n');
}

// ---- Markdown 生成 -------------------------------------------------------

/**
 * 散文の折返しを 1 段落へ戻す。日本語は語間に空白を持たないので原則は無連結だが、
 * 半角英数どうしが行またぎで隣接する場合（`JIS K` / `2208`）だけ空白を補う。
 */
/** 表の node から、版面の行（前後の空行を除く）とキャプション行を切り出す（キャプションは表の 1 行目ではない） */
function tableLayoutOf(node) {
  const body = node.lines.map((entry) => entry.text.replace(/[\s　]+$/, ''));
  // 版面をそのまま出すときは、印刷ページ番号の行を除く（鍵・組み直しの照合は body のまま）
  const printed = node.lines.filter((entry) => !entry.folio).map((entry) => entry.text.replace(/[\s　]+$/, ''));
  while (printed.length && !printed[0].trim()) printed.shift();
  while (printed.length && !printed[printed.length - 1].trim()) printed.pop();
  while (body.length && !body[0].trim()) body.shift();
  while (body.length && !body[body.length - 1].trim()) body.pop();
  // キャプション行は表の 1 行目ではないので先に切り離す。渡したままだとヘッダ行として
  // 吸われ、`表2-2-14 | 石粉…の粒度範囲` という誤った見出し行になる。
  const caption = [];
  while (body.length && (RE_TABLE_CAPTION.test(body[0]) || RE_FIGURE_CAPTION.test(body[0]))) {
    caption.push(body.shift());
  }
  while (body.length && !body[0].trim()) body.shift();
  printed.splice(0, caption.length);
  while (printed.length && !printed[0].trim()) printed.shift();
  return { body, caption, printed };
}

const stripSpacesForMatch = (text) => text.replace(/[\s　]/g, '');

function joinWrapped(lines) {
  let out = '';
  for (const line of lines) {
    // 版面の桁揃えで入った連続空白は 1 個へ畳む。HTML はどのみち連続空白を 1 個に描画するので
    // 表示は変わらず、ソースの diff と grep だけが読みやすくなる（表はコードブロックなので対象外）。
    const piece = line.text.replace(/^[\s　]+/, '').replace(/[\s　]+$/, '').replace(/[ 　]{2,}/g, ' ');
    if (!out) { out = piece; continue; }
    const needsSpace = /[0-9A-Za-z]$/.test(out) && /^[0-9A-Za-z]/.test(piece);
    out += needsSpace ? ` ${piece}` : piece;
  }
  return out;
}

/**
 * Markdown/MDX の記法として解釈される文字を無害化する。
 * 実測（中部 common 本文 21,227 行）では `<` `>` `{` `}` バッククォート `|` は 1 件も無く、
 * 出現するのは `[` `]`（半角の ［注］ 12 行）、`_`（URL 1 行）、`*`（表の中身のみ）だけだった。
 * 表はコードブロックへ入れるのでここへは来ない。
 */
function escapeInline(text) {
  return text.replace(/([\\`*_[\]<>{}|])/g, '\\$1');
}

/** 行頭がブロック記法に見える段落を無害化する（`0.08％…` が番号付きリストになるのを防ぐ）。 */
function escapeBlockStart(text) {
  return text
    .replace(/^(\d+)([.)])/, '$1\\$2')
    .replace(/^([#>+|-])/, '\\$1');
}

const RE_MD_HEADING = /^#{1,6}[ 　]+(\S.*)$/;
const RE_MD_BOLD_LINE = /^\*\*([^*]+)\*\*$/;
/**
 * XML の 1 行（`<?xml`・`<!DOCTYPE`・`<!ELEMENT`・`<!ATTLIST`・`<!--`（原本の `<!—` も）・`<タグ>`・`</タグ>` で始まる）か、
 * 版面の折り返しでタグやコメントの途中から始まる行（`ージョン情報>`・`****-->`）。段落としてまとめるのは 2 行以上の連なりだけ（ページの変わり目で 2 行だけ残る形がある）
 */
const RE_XML_LINE = /^\s*(?:<(?:\?xml|!DOCTYPE|!ELEMENT|!ATTLIST|!ENTITY|!--|!—|\/?[A-Za-z\u3040-\u30ff\u4e00-\u9fff][^<>]*>)|[^<>\s。、]{1,40}>|[^<>]*-->\s*$)/;
const XML_SAMPLE_MIN_LINES = 2;

/**
 * 画像から起こしたページ（review-status: visual-transcribed）は、文字起こしが見出しを `### …`、表を GFM
 * （`| 項目 | 記入欄 |` ＋ `|---|`）で書いている。平文として escape すると記法がそのまま画面に出ていた
 * （2026-10-28 の描画検査・近畿の必携。DN-0916）。
 * 段落の全行が見出しの記法なら太字の行（章記事の見出しの階層を崩さない）、全行が GFM の表なら表で出す。
 * 表の文字は文字起こしのまま（セルを escape し、セル内の改行 `<br>` だけ残す）なので、原典との照合は検査 14 が
 * 記法の文字を除いて行う。それ以外は null。
 * @returns {{ blocks: string[], table: boolean } | null}
 */
function renderTranscribedMarkdown(entries, { standardFigureTitles = false } = {}) {
  const lines = entries.map((entry) => entry.text.replace(/^[\s　]+|[\s　]+$/g, '')).filter(Boolean);
  if (lines.length === 0) return null;
  if (lines.every((line) => RE_MD_HEADING.test(line))) {
    return { blocks: lines.map((line) => `**${escapeInline(line.match(RE_MD_HEADING)[1])}**`), table: false };
  }
  // 文字起こしが図の題名を太字（`**図6－5　コバリーの図**`）で書いた行。平文として escape すると ** がそのまま画面に出ていた（DN-1516）
  // 図の番号を持つ題名なら、他の図の題名と同じくキャプション・原本から切り出した図・SourceRef にする
  if (lines.every((line) => RE_MD_BOLD_LINE.test(line))) {
    const inner = lines.map((line) => line.match(RE_MD_BOLD_LINE)[1].trim());
    if (inner.length === 1 && isFigureCaption(inner[0], { standardTitles: standardFigureTitles })) return { blocks: [], table: false, figureTitle: inner[0] };
    return { blocks: inner.map((text) => `**${escapeInline(text)}**`), table: false };
  }
  // 見出しと区切りだけの GFM で、図の題名（`| G型　標準図 | 長期間の路側工事 | 夜間工事 |`）は図のキャプションにする（DN-1053）
  if (lines.length === 2 && RE_GFM_ROW.test(lines[0]) && RE_GFM_SEPARATOR.test(lines[1])) {
    const title = lines[0].replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim()).join(' ');
    if (standardFigureTitles && RE_STANDARD_FIGURE_TITLE.test(title)) return { blocks: [], table: false, figureTitle: title };
  }
  const table = parseTranscribedGfmTable(lines);
  if (table) return { blocks: [table], table: true };
  return null;
}

const RE_GFM_ROW = /^\|.*\|$/;
const RE_GFM_SEPARATOR = /^\|(\s*:?-{3,}:?\s*\|)+$/;

/** 文字起こしの GFM の表（見出し行・区切り行・本体の行がそろい、列の数が同じ）を章記事の表にする。違えば null。 */
export function parseTranscribedGfmTable(lines) {
  if (lines.length < 2 || !lines.every((line) => RE_GFM_ROW.test(line)) || !RE_GFM_SEPARATOR.test(lines[1])) return null;
  const split = (line) => line.replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim());
  const header = split(lines[0]);
  const separator = split(lines[1]);
  const rows = lines.slice(2).map(split);
  if (separator.length !== header.length || rows.some((row) => row.length !== header.length)) return null;
  const cell = (text) => text.split(/<br\s*\/?>/i).map((piece) => escapeInline(piece.trim())).join('<br />');
  const row = (cells) => `| ${cells.map(cell).join(' | ')} |`;
  return [row(header), `| ${separator.map((s) => s.replace(/\s/g, '')).join(' | ')} |`, ...rows.map(row)].join('\n');
}

/**
 * 見出しの無い 1 行だけの表で、図の題名（標準図の `Ａ―３型 標準図 | ４車線以上 … | 夜間作業`）のもの。
 * 原本では図の枠の上の題名で、本体は図（テキスト層に無い）なので、表ではなく図のキャプションとして出す（DN-1053）
 */
function isFigureTitleRow(part, standardTitles) {
  return standardTitles && part.kind === 'table' && part.rows.length === 1 && part.header.every((cells) => cells.every((cell) => !cell)) && isFigureCaption(part.rows[0][0] ?? '', { standardTitles });
}

/** 組み直した表の部品 1 つを Markdown にする（部品の種類は applyTableOverride のコメント）。 */
function renderOverridePart(part) {
  if (part.kind === 'caption') return `**${escapeInline(part.text)}**`;
  if (part.kind === 'text' || part.kind === 'note') return escapeBlockStart(escapeInline(part.text));
  if (part.kind === 'list') return part.items.map((item) => `- ${escapeBlockStart(escapeInline(item))}`).join('\n');
  if (part.kind === 'verbatim') return ['```text', ...part.lines, '```'].join('\n');
  const row = (cells, bold = false) =>
    `| ${cells.map((cell) => (cell && bold ? `**${escapeInline(cell)}**` : escapeInline(cell))).join(' | ')} |`;
  // 見出しの結合セル（横に結合した上段の見出し・縦に結合した列名）は GFM で表せないので、
  // 結合（{same}）だった欄は空欄で出す。繰り返すと列幅が膨らみスマホで読めない。
  // 文字が同じでも結合ではない欄（粒度区分の (13) が隣り合う列）は消さない（DN-1052）
  const header = part.header.map((cells, r) => cells.map((cell, c) => (part.headerMerged?.[r]?.[c] ? '' : cell)));
  return [
    row(header[0]),
    `| ${header[0].map(() => '---').join(' | ')} |`,
    // 2 段目以降の見出し行は GFM の見出しにできないので太字の行にする
    ...header.slice(1).map((cells) => row(cells, true)),
    ...part.rows.map((cells) => row(cells)),
  ].join('\n');
}

const formatPages = (pages) =>
  pages.length === 0 ? '' : pages.length === 1 ? `${pages[0]}` : `${pages[0]}-${pages[pages.length - 1]}`;

/**
 * figureOf: (chapterId, sourceRef, caption) → 差し込む <ArticleImage> の文字列 | null。
 * 切り出した図が台帳に無いキャプションは今までどおりキャプションと SourceRef だけを出す（検査 20 が落とす）。
 */
function renderChapter(chapter, tableOutcomes = [], tableOverrides = new Map(), verbatimTables = [], amendmentNote = null, amendmentRows = null, figureOf = null, transcribedTables = [], { standardFigureTitles = false, groupedRecords = null } = {}) {
  // 章記事は next-mdx-remote で MDX としてコンパイルする（<SourceRef> を解決するため）。
  // MDX は HTML コメントを受け付けないので、注記は MDX コメント {/* */} で書く。
  const lines = [
    '{/* 自動生成: scripts/build/build-standard-articles.mjs。直接編集しない。',
    '    原典（逐語文字起こし）は content/site/standards-library/ 側が真実源。 */}',
    '',
  ];
  const push = (block) => { lines.push(block, ''); };
  if (amendmentNote) push(amendmentNote);
  // 訂正・追加の行は、その条の本文の後（次の節・条の見出しの前）に差し込む。章に当たる条が無い行は章末へ
  // 3 段の番号（編-章-節）の行は、その節の冒頭（最初の条の前）に置く
  const rowsByArticle = new Map();
  const keyOf = (row) => (row.articleNumber ? `article:${row.articleNumber}` : row.sectionNumber ? `section:${row.sectionNumber}` : '');
  for (const row of amendmentRows?.rows ?? []) rowsByArticle.set(keyOf(row), [...(rowsByArticle.get(keyOf(row)) ?? []), row]);
  let openArticle = null;
  const flushAmendments = () => {
    const rows = openArticle && rowsByArticle.get(openArticle);
    if (rows) {
      const level = openArticle.startsWith('section:') ? '###' : '####';
      push(renderAmendmentBlock(rows, amendmentRows.amendment, { heading: `${level} ${amendmentRows.amendment.label}の訂正・追加` }));
      rowsByArticle.delete(openArticle);
    }
    openArticle = null;
  };
  if (chapter.nodes.length === 0) {
    // 原本が章名だけで本文を持たない章（中部の特記仕様書 10-9 地下横断歩道など＝特記事項が無い章）
    push('原本ではこの章は章名だけで、本文はありません。');
  }
  // 原典には条を持たない節がある（第1編第3章第1節 適用は項が節へ直付け）。そのまま H2→H4 に
  // すると見出しレベルが飛ぶので、条が無い節の項は H3 へ繰り上げる。入れ子の深さは変わらない。
  let sectionHasArticle = false;
  // 節を持たない章（工事必携の要綱は `第１章 総則` の下に `第１ 目的` が直に並ぶ）は条を H2 に上げる
  const hasSection = chapter.nodes.some((node) => node.role === 'heading' && node.kind === 'section');
  // 最初の節より前の条・項（手引きの冒頭の `1. 施工体制台帳`）は H2 から始める（H1→H3 の飛び越しを作らない）
  let sectionOpen = false;
  const levelBase = () => (hasSection && sectionOpen ? 2 : 1);
  // 「適用すべき諸基準」の節・条の中の表領域は基準類の一覧なので、専用の組み直しを先に試す
  let inStandardsList = false;
  // 版面のまま残った表の台帳（--table-inventory）に、どの見出しの下の表かを残す
  let lastHeading = '';
  // 組み直しの absorbs（直前の版面の取り込み）のために、この章で出た版面を key で覚える
  const seenBodies = new Map();
  // 組み直しの absorbsParagraphs: 表の領域の外で段落に化けた表の行・見出し（DN-0755）。宣言した文字が
  // 表のすぐ前・後の段落と一致するときだけ段落を出さずに表へ渡す。同じ版面（key）でも機関によって後ろの段落が
  // 違う（北海道版は ㎝ が cm）ことがあるので、一致しない箇所ではその組み直しを使わずに版面から出す
  // （段落の文字を表へ持ち込まない。生成のログに出す）
  const absorbedNodes = new Set();
  const absorbedParagraphs = new Map();
  const paragraphMismatch = new Set();
  // 同じ版面（key）が同じ章に 2 回出て、後ろの段落（表の本体）が違うもの（近畿版 表3-2-14 と 3-2-15・DN-1052）は
  // paragraphVariants の候補から段落が一致するものを選ぶ。選んだ中身をその表の位置でだけ使う
  const nodeOverride = new Map();
  chapter.nodes.forEach((node, index) => {
    if (node.type !== 'table') return;
    const { body } = tableLayoutOf(node);
    const base = body.length ? tableOverrides.get(tableKey(body)) : undefined;
    if (!base || base.review?.status !== 'approved') return;
    const candidates = [base, ...variantsOf(base)].filter((candidate) => candidate.absorbsParagraphs);
    if (candidates.length === 0) return;
    // before・after とも原本の並び順。before は表の直前の段落で終わり、after は表の直後の段落から始まる。
    // 宣言の段落の区切りと生成器の段落の区切りは一致しなくてよい（DN-0864 で箇条を 1 行ずつの段落に分けた）。
    // 表から離れる向きに段落をたどり、空白を除いてつないだ文字が宣言をつないだ文字とちょうど一致したら取り込む
    const neighbors = (texts, start, step) => {
      const want = stripSpacesForMatch(texts.join(''));
      if (!want) return [];
      const found = [];
      let acc = '';
      for (let k = start; k >= 0 && k < chapter.nodes.length; k += step) {
        const neighbor = chapter.nodes[k];
        // 段落（番号付きの項 `（2）…` を含む）だけを取り込む。注記・キャプション・見出しは取り込まない
        if (neighbor.role === 'heading' || !['paragraph', 'item'].includes(neighbor.type)) return [null];
        const text = stripSpacesForMatch(joinWrapped(neighbor.lines));
        acc = step > 0 ? acc + text : text + acc;
        found.push(neighbor);
        if (acc.length >= want.length) return acc === want ? found : [null];
      }
      return [null];
    };
    for (const candidate of candidates) {
      const declared = candidate.absorbsParagraphs;
      const matched = [
        ...neighbors(declared.before ?? [], index - 1, -1),
        ...neighbors(declared.after ?? [], index + 1, 1),
      ];
      if (matched.some((n) => n === null)) continue;
      for (const n of matched) absorbedNodes.add(n);
      absorbedParagraphs.set(node, declared);
      if (candidate !== base) nodeOverride.set(node, candidate);
      return;
    }
    paragraphMismatch.add(node);
  });
  const pendingAbsorbed = new Map();

  // XML の出力例（`<?xml …?>`・`<基礎情報>` が 1 行ずつ並ぶ）は段落に割ると山括弧のタグが本文に連なって読めない（DN-1516）。
  // 全行がタグで始まる段落が続く間はまとめ、原文の行のままコードブロックで出す
  let xmlLines = [];
  const flushXml = () => {
    // 表のコードブロック（```text・検査 14 が版面のまま残った表として数える）と分けて ```xml にする
    if (xmlLines.length >= XML_SAMPLE_MIN_LINES) push(['```xml', ...xmlLines, '```'].join('\n'));
    else xmlLines.forEach((line) => push(escapeBlockStart(escapeInline(line))));
    xmlLines = [];
  };
  for (let node of chapter.nodes) {
    if (absorbedNodes.has(node)) continue;
    // 印刷ページ番号の行。文と混ざっていればここで除く（表に取り込む段落の照合は除く前の文字で済んでいる）。
    // 番号だけの塊は図の置き場所（figures.json の anchor）に使われるので、印を付けて出し、図を入れた後で落とす
    if (node.role !== 'heading' && node.type !== 'table' && node.lines.some((entry) => entry.folio)) {
      const kept = node.lines.filter((entry) => !entry.folio);
      if (kept.length === 0) {
        push(`${escapeBlockStart(escapeInline(joinWrapped(node.lines)))}${DROP_LINE}`);
        continue;
      }
      // 文の頭に番号が貼り付いていた塊は、落とした跡として前の段落とつなげるようにする
      if (node.lines[0].folio) push(DROP_LINE);
      node = { ...node, lines: kept, pages: [...new Set(kept.map((entry) => entry.page))] };
    }
    if (node.type === 'paragraph' && node.role !== 'heading' && node.lines.length && node.lines.every((line) => RE_XML_LINE.test(line.text))) {
      xmlLines.push(...node.lines.map((line) => line.text.trim()));
      continue;
    }
    if (xmlLines.length) flushXml();
    if (node.role === 'heading') {
      if (node.kind === 'section' || node.kind === 'article') flushAmendments();
      if (node.kind === 'article') openArticle = `article:${node.number}`;
      if (node.kind === 'section') openArticle = `section:${chapter.bookNumber}-${chapter.chapterNumber}-${node.number}`;
      lastHeading = node.raw;
      if (node.kind === 'section') {
        sectionHasArticle = false;
        sectionOpen = true;
        inStandardsList = STANDARDS_LIST_SCOPE.test(node.title);
        push(`## 第${node.number}節 ${escapeInline(node.title)}`);
      } else if (node.kind === 'article') {
        sectionHasArticle = true;
        inStandardsList = STANDARDS_LIST_SCOPE.test(node.title);
        push(`${'#'.repeat(levelBase() + 1)} ${node.number} ${escapeInline(node.title)}`);
      } else {
        push(`${'#'.repeat(sectionHasArticle ? levelBase() + 2 : levelBase() + 1)} ${node.number}. ${escapeInline(node.title)}`);
      }
      continue;
    }
    const pages = formatPages(node.pages);
    if (node.type === 'toc') {
      push(escapeInline(joinWrapped(node.lines)));
      continue;
    }
    if (node.type === 'table') {
      const { body, caption, printed } = tableLayoutOf(node);
      const folioTexts = new Set(node.lines.filter((entry) => entry.folio).map((entry) => entry.text.trim()));

      const listed = inStandardsList && caption.length === 0 && body.length ? tryStandardsList(body) : null;
      if (listed?.ok) {
        // 基準類の一覧は 1 項目 1 行の箇条書き（列に分けない理由は tryStandardsList のコメント）
        tableOutcomes.push(listed.reason);
        push(listed.items.map((item) => `- ${escapeBlockStart(escapeInline(item))}`).join('\n'));
        push(`<SourceRef pages="${pages}" kind="table" />`);
        continue;
      }
      // 表の領域に吸われた図のキャプション（中部の特記 1-3 の図3-1）にも、台帳の図を差し込む（DN-0881）
      const pushTableCaption = (text) => {
        push(`**${escapeInline(text)}**`);
        const figure = isFigureCaption(text, { standardTitles: standardFigureTitles }) ? figureOf?.(chapter.chapterId, pages, text) : null;
        if (figure) push(figure);
      };
      if (caption.length) pushTableCaption(caption.map((l) => l.trim()).join(' '));

      // 原本と照合して組み直した表（content/sources/standards/tables）。検証済みで文字の過不足が
      // ゼロのものだけ使う。検証済みなのに文字が合わないのは組み直しの誤りなので生成を止める。
      const key = body.length ? tableKey(body) : null;
      if (paragraphMismatch.has(node)) console.log(`  [absorbsParagraphs] ${chapter.chapterId}: 組み直した表 ${key} の前後の段落がこの文書では違うので、組み直しを使わず版面から出す`);
      const override = key && !paragraphMismatch.has(node) ? (nodeOverride.get(node) ?? tableOverrides.get(key)) : undefined;
      const applied = override
        ? applyTableOverride(body, override, { lookup: (ref) => tableOverrides.get(ref), absorbedBodies: seenBodies })
        : null;
      if (key) seenBodies.set(key, body);
      if (override && !applied.ok && applied.reason !== 'override-unreviewed') {
        throw new Error(`組み直した表 ${key}（章 ${chapter.chapterId}）を適用できない: ${applied.reason} ${applied.detail ?? ''}`);
      }
      if (applied?.ok) {
        tableOutcomes.push(applied.reason);
        if (applied.kind === 'absorbed') {
          // 後ろの版面が文字ごと取り込んで出す。取り込まれずに章が終わったら下で止める
          pendingAbsorbed.set(key, applied.into);
          push(`{/* table-override: ${key} absorbed-into ${applied.into} */}`);
          continue;
        }
        if (groupedRecords) groupedRecords.push({ key, prepared: prepareGroupedTable(override, (ref) => tableOverrides.get(ref)) });
        push(`{/* table-override: ${key} */}`);
        for (const absorbed of override.absorbs ?? []) pendingAbsorbed.delete(absorbed);
        if (applied.kind === 'verbatim') {
          const extra = absorbedParagraphs.get(node) ?? {};
          push(['```text', ...(extra.before ?? []), ...printed, ...(extra.after ?? []), '```'].join('\n'));
        } else {
          const splitNumbers = splitPageNumbers(applied.parts.filter((part) => part.kind === 'text').map((part) => part.text));
          for (const part of applied.parts) {
            if ((part.kind === 'text' || part.kind === 'note') && (folioTexts.has(part.text.trim()) || splitNumbers.has(part.text.trim()))) push(`${renderOverridePart(part)}${DROP_LINE}`);
            else if (part.kind === 'verbatim') push(renderOverridePart({ ...part, lines: part.lines.filter((line) => !folioTexts.has(line.trim())) }));
            else if (part.kind === 'caption') pushTableCaption(part.text);
            else if (isFigureTitleRow(part, standardFigureTitles)) pushTableCaption(part.rows[0].join(' '));
            else push(renderOverridePart(part));
          }
        }
        push(`<SourceRef pages="${pages}" kind="table" />`);
        continue;
      }

      const restored = body.length ? tryGfmTable(body) : { ok: false, reason: 'empty-layout' };
      tableOutcomes.push(restored.reason);
      if (!restored.ok && key) {
        verbatimTables.push({ key, chapterId: chapter.chapterId, pages: node.pages, caption, context: lastHeading, body, draft: Boolean(override) });
      }

      if (restored.ok) {
        const row = (cells) => `| ${cells.map((cell) => escapeInline(cell)).join(' | ')} |`;
        push([
          row(restored.header),
          `| ${restored.header.map(() => '---').join(' | ')} |`,
          ...restored.rows.map(row),
        ].join('\n'));
      } else {
        // 復元できなかった版面は 1 文字も落とさずそのまま出す（キャプションは上で別に出した）。
        push(['```text', ...caption, ...printed, '```'].join('\n'));
      }
      push(`<SourceRef pages="${pages}" kind="table" />`);
      continue;
    }
    if (node.type === 'caption') {
      // 原本では図表が画像で、テキスト層にキャプションしか無いケース。原本のページ画像から切り出した図を
      // キャプションの下に置く（台帳 content/sources/standards/{agency}/{document}/figures.json・DN-0865）
      const caption = joinWrapped(node.lines);
      push(`**${escapeInline(caption)}**`);
      const figure = figureOf?.(chapter.chapterId, pages, caption);
      if (figure) push(figure);
      push(`<SourceRef pages="${pages}" kind="figure" />`);
      continue;
    }
    if (node.type === 'note') {
      push(`> ${escapeInline(joinWrapped(node.lines))}`);
      continue;
    }
    const markdown = renderTranscribedMarkdown(node.lines, { standardFigureTitles });
    // 図の題名の段落（標準図の題名。テキスト層では本文の段落になる）は、キャプションと原本から切り出した図にする（DN-1053）
    const figureTitle = markdown?.figureTitle ?? (standardFigureTitles && node.type === 'paragraph' && RE_STANDARD_FIGURE_TITLE.test(joinWrapped(node.lines)) ? joinWrapped(node.lines) : null);
    if (figureTitle) {
      push(`**${escapeInline(figureTitle)}**`);
      const figure = figureOf?.(chapter.chapterId, pages, figureTitle);
      if (figure) push(figure);
      push(`<SourceRef pages="${pages}" kind="figure" />`);
      continue;
    }
    if (markdown) {
      markdown.blocks.forEach(push);
      if (markdown.table) {
        tableOutcomes.push('restored');
        transcribedTables.push(node);
        push(`<SourceRef pages="${pages}" kind="table" />`);
      }
      continue;
    }
    push(escapeBlockStart(escapeInline(joinWrapped(node.lines))));
  }
  if (xmlLines.length) flushXml();
  flushAmendments();
  const unplaced = [...rowsByArticle.values()].flat();
  if (unplaced.length) {
    push(renderAmendmentBlock(unplaced, amendmentRows.amendment, {
      heading: `## ${amendmentRows.amendment.label}の訂正・追加（この章の条に当たらないもの）`,
      withArticle: true,
    }));
  }
  const [leftover] = pendingAbsorbed;
  if (leftover) {
    throw new Error(`組み直した表 ${leftover[0]}（章 ${chapter.chapterId}）は ${leftover[1]} に取り込まれる宣言だが、${leftover[1]} が後ろに出てこない（本文が消える）`);
  }

  // 末尾の余分な空行を 1 本に畳む
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  return `${lines.join('\n')}\n`;
}

// ---- manifest ------------------------------------------------------------

/**
 * 章の節・条を manifest 用に畳む。
 * アンカー ID は保存しない。ページ側が src/lib/toc.ts の extractHeadings（rehypeHeadingIds と
 * 同じ生成規則）で導出するため、ここに置くと第 2 の真実源になる。
 */
function summarizeChapter(chapter) {
  const sections = [];
  // 節を持たない章（要綱の `第１章 総則` の下に `第１ 目的` が直に並ぶ）の条は章の直下に置く
  const articles = [];
  let section = null;
  for (const node of chapter.nodes) {
    if (node.role !== 'heading') continue;
    if (node.kind === 'section') {
      section = {
        number: node.number,
        title: node.title,
        headingText: `第${node.number}節 ${node.title}`,
        firstPage: node.page,
        lastPage: node.page,
        articles: [],
      };
      sections.push(section);
      continue;
    }
    if (!section) {
      if (node.kind === 'article') articles.push({ number: node.number, title: node.title, headingText: `${node.number} ${node.title}`, page: node.page });
      continue;
    }
    section.lastPage = Math.max(section.lastPage, node.page);
    if (node.kind === 'article') {
      section.articles.push({
        number: node.number,
        title: node.title,
        headingText: `${node.number} ${node.title}`,
        page: node.page,
      });
    }
  }
  return { sections, articles };
}

/** 表の復元結果を集計する。gfm と verbatim の合計が表ブロック数と一致することを検査側が見る。 */
function tallyTables(outcomes) {
  return {
    tablesGfm: outcomes.filter((reason) => reason === 'restored').length,
    tablesList: outcomes.filter((reason) => reason === 'restored-standards-list').length,
    // 原本と照合して組み直した表・一覧（content/sources/standards/tables）
    tablesOverride: outcomes.filter((reason) => reason === 'restored-override').length,
    tablesVerbatim: outcomes.filter((reason) => !reason.startsWith('restored')).length,
  };
}

/** GFM にしなかった理由の内訳。「試したが落ちた」と「そもそも見ていない」を区別するため必ず残す。 */
function tallyReasons(outcomes) {
  const tally = {};
  for (const reason of outcomes) tally[reason] = (tally[reason] ?? 0) + 1;
  return tally;
}

function countNodes(chapter) {
  const stats = { sections: 0, articles: 0, clauses: 0, paragraphs: 0, items: 0, notes: 0, tables: 0, captions: 0 };
  for (const node of chapter.nodes) {
    if (node.role === 'heading') {
      if (node.kind === 'section') stats.sections += 1;
      else if (node.kind === 'article') stats.articles += 1;
      else stats.clauses += 1;
      continue;
    }
    if (node.type === 'table') stats.tables += 1;
    else if (node.type === 'caption') stats.captions += 1;
    else if (node.type === 'note') stats.notes += 1;
    else if (node.type === 'item') stats.items += 1;
    else stats.paragraphs += 1;
  }
  return stats;
}

// ---- 本体 ---------------------------------------------------------------

export function buildDocument(document, overrides, { write = true, verbatimTables = [] } = {}) {
  const analysis = analyzeDocument(document, overrides);
  const pages = loadDocumentPages(document);
  const pageText = new Map(pages.map((p) => [p.page, p.lines.join('\n')]));

  const canonicalCommon = overrides.canonical?.commonAgencyId ?? 'kinki';
  // 章の索引可否は文書の索引可否を継承する。同一原本を 10 機関が公開しているので、
  // role=common は canonical 機関だけを索引対象にする（src/lib/standards.ts と同じ方針）。
  // 同じ要綱を他の機関・版でも収録している文書は、設定 editionCanonical の 1 本だけを索引に載せる
  const edition = editionDuplicateOf(overrides, `${document.agencyId}/${document.documentId}`);
  const indexable = document.duplicateOf || edition
    ? false
    : document.role !== 'common' || document.agencyId === canonicalCommon;
  const indexableReason = document.duplicateOf
    ? `duplicateOf=${document.duplicateOf}`
    : edition
    ? `editionCanonical=${edition.canonical.document}${edition.canonical.item ? `#${edition.canonical.item}` : ''}`
    : indexable
      ? 'canonical'
      : `canonical-common=${canonicalCommon}`;

  const outDir = join(ARTICLES_ROOT, document.agencyId, document.documentId);
  const chapterDir = join(outDir, 'chapters');
  if (write) {
    // 章が減ったときに古い .md が残らないよう chapters/ は毎回作り直す
    if (existsSync(chapterDir)) rmSync(chapterDir, { recursive: true });
    mkdirSync(chapterDir, { recursive: true });
  }

  // 大きすぎる章は節ページに分ける（基準は設定・切り出しは src/lib/standards-section-split.mjs）。
  // 判定はここだけで行い、サイトは manifest の splitBySection を読む。
  const splitThreshold = overrides.sectionPages?.minOutputBytes ?? Infinity;
  // 版面が同じでも文書ごとに中身が違う組み直し（documentVariants）は、この文書のもので置き換えて使う
  const tableOverrides = loadTableOverrides(`${document.agencyId}/${document.documentId}`);
  const amendment = amendmentPagesOf(
    getCatalog(),
    overrides.documents?.[`${document.agencyId}/${document.documentId}`]?.amendments,
    `${document.agencyId}/${document.documentId}`,
  );

  // 原本のページ画像から切り出した図（台帳 content/sources/standards/{agency}/{document}/figures.json）
  const documentKey = `${document.agencyId}/${document.documentId}`;
  const lookupFigure = figureLookup(documentKey);
  const figureOf = (chapterId, sourceRef, caption) => {
    const entry = lookupFigure(chapterId, sourceRef, caption);
    return entry ? renderFigureImage(documentKey, entry) : null;
  };

  const chapters = analysis.chapters.map((chapter) => {
    // 冊子の項目（近畿の必携の 14 項 公衆災害防止対策要綱など）が他の収録の方を索引に載せる側なら、その章は載せない
    const itemEdition = chapter.item ? editionDuplicateOf(overrides, `${document.agencyId}/${document.documentId}`, chapter.item) : null;
    const tableOutcomes = [];
    const chapterTables = [];
    // 画像から起こしたページの GFM の表（段落として解析された塊）。表の数に足す（DN-0916）
    const transcribedTables = [];
    const amendmentPages = amendment?.byChapter.get(chapter.chapterId) ?? null;
    const rows = amendment?.rowsByChapter.get(chapter.chapterId) ?? [];
    const groupedRecords = overrides.documents?.[documentKey]?.tableLayout === 'grouped' ? [] : null;
    // 長音の化けと印刷用の文字は、表の組み直し（版面が鍵）を済ませた後の出力で直す（DN-1564）
    const markdown = removePrintArtifacts(repairLibraryChouon(insertAnchoredFigures(renderChapter(
      documentKey === 'mlit/sekou-kanri-kijun' ? { ...chapter, nodes: sekouKanriNodes(chapter) } : chapter,
      tableOutcomes, tableOverrides, chapterTables,
      amendmentPages ? renderAmendmentNote(amendment, rows.length > 0) : null,
      rows.length ? { amendment, rows } : null,
      figureOf,
      transcribedTables,
      { standardFigureTitles: overrides.documents?.[`${document.agencyId}/${document.documentId}`]?.standardFigureTitles === true, groupedRecords },
    ), documentKey, chapter.chapterId)), folioTokens(pages, chapter.sourcePages));
    verbatimTables.push(...chapterTables.map((table) => ({ ...table, document: `${document.agencyId}/${document.documentId}` })));
    const file = `chapters/${chapter.chapterId}.md`;
    if (write) writeMdxFile(join(outDir, file), markdown);
    const grouped = groupedRecords?.length ? projectGroupedChapter(markdown, groupedRecords, { sourceUrl: document.sourceUrl, figuresOf: tableFiguresOf(documentKey, chapter.chapterId) }) : null;
    const presentationFile = grouped ? `chapters/${chapter.chapterId}.grouped.json` : null;
    if (grouped) {
      const errors = groupedCoverageErrors(grouped);
      if (errors.length) throw new Error(errors.join('\n'));
      if (write) writeFileSync(join(outDir, presentationFile), repairLibraryChouon(JSON.stringify(groupedArtifact(grouped), null, 2)) + '\n');
      const reasons = tallyReasons(grouped.tables.map((table) => table.reason));
      console.log(`  [grouped] ${chapter.chapterId}: ${JSON.stringify(reasons)}`);
    }
    const sourceText = chapter.sourcePages.map((page) => pageText.get(page)).join('\n');
    const outputBytes = Buffer.byteLength(markdown, 'utf8');
    const { sections, articles: chapterArticles } = summarizeChapter(chapter);
    const bodyless = chapter.nodes.length === 0;
    return {
      chapterId: chapter.chapterId,
      title: chapter.chapterLabel !== undefined
        ? [chapter.bookLabel, chapter.chapterLabel, chapter.chapterTitle].filter(Boolean).join(' ')
        : `第${chapter.bookNumber}編 ${chapter.bookTitle} 第${chapter.chapterNumber}章 ${chapter.chapterTitle}`,
      bookNumber: chapter.bookNumber,
      bookTitle: chapter.bookTitle,
      chapterNumber: chapter.chapterNumber,
      chapterTitle: chapter.chapterTitle,
      // 目次（outline）で切った文書は「第N編」「第N章」と書けないので、表示の語を持たせる（サイトはこれを優先する）
      ...(chapter.chapterLabel !== undefined ? { bookLabel: chapter.bookLabel, chapterLabel: chapter.chapterLabel } : {}),
      file,
      ...(presentationFile ? { presentationFile } : {}),
      firstPage: chapter.firstPage,
      lastPage: chapter.lastPage,
      sourceParts: chapter.sourceParts,
      sourcePages: chapter.sourcePages,
      sourceSha256: sha256(sourceText),
      outputSha256: sha256(markdown),
      outputBytes,
      splitBySection: sections.length >= 2 && outputBytes >= splitThreshold,
      sections,
      ...(chapterArticles.length ? { articles: chapterArticles } : {}),
      ...(chapter.plainArticles ? { plainArticles: true } : {}),
      ...(chapter.item ? { item: chapter.item } : {}),
      ...(itemEdition ? { editionCanonical: itemEdition.canonical } : {}),
      stats: (({ tables, ...rest }) => ({ ...rest, tables: tables + transcribedTables.length, paragraphs: rest.paragraphs - transcribedTables.length }))({ ...countNodes(chapter), ...tallyTables(tableOutcomes) }),
      tableOutcomes: tallyReasons(tableOutcomes),
      // 本文の無い章は中身が章名だけなので検索に載せない（読める状態は保つ）
      indexable: indexable && !bodyless && !itemEdition,
      ...(bodyless ? { bodyless: true } : {}),
      ...(amendmentPages || rows.length
        ? {
            amendments: {
              document: `${amendment.source.agencyId}/${amendment.source.documentId}`,
              pages: amendmentPages ?? [],
              ...(rows.length ? { rows: rows.length } : {}),
            },
          }
        : {}),
      duplicateOf: document.duplicateOf ?? null,
      reviewStatus:
        analysis.reviewQueue.some((q) => q.page >= chapter.firstPage && q.page <= chapter.lastPage) ||
        analysis.rejects.some((q) => q.page >= chapter.firstPage && q.page <= chapter.lastPage)
          ? 'needs-review'
          : 'clean',
    };
  });

  const manifest = {
    version: 1,
    generator: 'scripts/build/build-standard-articles.mjs',
    agencyId: document.agencyId,
    agencyName: document.agencyName,
    documentId: document.documentId,
    documentTitle: document.title,
    documentRole: document.role,
    catalogSourceSha256: document.sourceSha256,
    pages: document.pages,
    bodyStart: analysis.bodyStart,
    frontMatter: {
      firstPage: analysis.frontMatter.firstPage,
      lastPage: analysis.frontMatter.lastPage,
      pageCount: analysis.frontMatter.pages.length,
      note: '表紙・目次。構造化の対象外（原典の逐語ページで参照する）。',
      ...(analysis.frontMatter.outlinePages.length ? { outlinePages: analysis.frontMatter.outlinePages } : {}),
    },
    indexable,
    indexableReason,
    duplicateOf: document.duplicateOf ?? null,
    // 柱でなく本文中の見出しで章を切った文書（設定 chapterSource）。章の境目のページは前後の章が共有する
    ...(['headings', 'outline'].includes(overrides.documents?.[`${document.agencyId}/${document.documentId}`]?.chapterSource)
      ? { chapterSource: overrides.documents[`${document.agencyId}/${document.documentId}`].chapterSource }
      : {}),
    ...(overrides.documents?.[`${document.agencyId}/${document.documentId}`]?.printPageRequired === false ? { printPageRequired: false } : {}),
    audit: {
      ...analysis.audit,
      chapters: chapters.length,
      assignedPages: chapters.reduce((sum, c) => sum + c.sourcePages.length, 0),
      removedRunningHeaders: analysis.removed.runningHeaders.length,
      removedPrintPageNumbers: analysis.removed.printPageNumbers.length,
      removedChapterFront: analysis.removed.chapterFront.length,
      removedFolios: analysis.removed.folios.length,
      dedentedPages: analysis.removed.dedents.length,
      tables: chapters.reduce((sum, c) => sum + c.stats.tables, 0),
      tablesGfm: chapters.reduce((sum, c) => sum + c.stats.tablesGfm, 0),
      tablesList: chapters.reduce((sum, c) => sum + c.stats.tablesList, 0),
      tablesOverride: chapters.reduce((sum, c) => sum + c.stats.tablesOverride, 0),
      tablesVerbatim: chapters.reduce((sum, c) => sum + c.stats.tablesVerbatim, 0),
    },
    tableOutcomes: chapters.reduce((tally, c) => {
      for (const [reason, count] of Object.entries(c.tableOutcomes)) {
        tally[reason] = (tally[reason] ?? 0) + count;
      }
      return tally;
    }, {}),
    removedSamples: {
      runningHeaders: analysis.removed.runningHeaders.slice(0, 3),
      printPageNumbers: analysis.removed.printPageNumbers.slice(0, 3),
      chapterFront: analysis.removed.chapterFront.slice(0, 6),
    },
    rejects: analysis.rejects,
    reviewQueue: analysis.reviewQueue,
    // 原本どおりと確かめて設定で受け入れた review と、柱の誤植の補正（どちらも設定 documents.* が理由を持つ）
    acceptedReview: analysis.acceptedReview,
    headerCorrections: analysis.removed.headerCorrections,
    chapters,
  };

  // 章・節の題名にも長音の化けがある
  const serialized = repairLibraryChouon(JSON.stringify(manifest, null, 2));
  if (write) writeMdxFile(join(outDir, 'manifest.json'), `${serialized}\n`);
  return JSON.parse(serialized);
}

function main() {
  const args = process.argv.slice(2);
  const check = args.includes('--check');
  // --table-inventory=<path>: 版面のまま残った表を key ごとに束ねて書き出す（原本照合の作業台帳）
  const inventoryPath = args.find((a) => a.startsWith('--table-inventory='))?.split('=')[1] ?? null;
  const verbatimTables = [];
  const explicit = args.filter((a) => !a.startsWith('--'));
  const overrides = loadOverrides();
  const catalog = getCatalog();
  const targets = explicit.length > 0 ? explicit : (overrides.build?.documents ?? []);

  if (targets.length === 0) {
    console.error(`生成対象がゼロ件。${datasetPath('config.standards-structure')} の build.documents を確認する。`);
    process.exitCode = 2;
    return;
  }

  let failed = 0;
  for (const target of targets) {
    const [agencyId, documentId] = target.split('/');
    const document = catalog.documents.find(
      (d) => d.agencyId === agencyId && d.documentId === documentId,
    );
    if (!document) {
      console.error(`✗ ${target}: catalog.json に存在しない`);
      failed += 1;
      continue;
    }
    const manifest = buildDocument(document, overrides, { write: !check, verbatimTables });
    const a = manifest.audit;
    console.log(
      `${check ? '(check) ' : ''}${target}: 章 ${a.chapters} / 本文 ${a.bodyPages}p ` +
        `(前付け ${a.frontMatterPages}p) / 行 割当 ${a.assignedLines} + 除去 ${a.removedLines} ` +
        `= ${a.bodyLineTotal}（未割当 ${a.unassignedLines}） / 表 ${a.tables}（GFM ${a.tablesGfm} / 基準類の一覧 ${a.tablesList} / 原本照合 ${a.tablesOverride} / 版面保持 ${a.tablesVerbatim}） / rejects ${manifest.rejects.length} ` +
        `/ review ${manifest.reviewQueue.length} / indexable ${manifest.indexable}（${manifest.indexableReason}）`,
    );
    if (a.unassignedLines !== 0 || manifest.rejects.length > 0) failed += 1;
  }
  if (inventoryPath) {
    // 同じ表（key が同じ）を持つ文書・章を seenIn に束ねる。先頭の出現を代表にする
    const byKey = new Map();
    for (const table of verbatimTables) {
      const entry = byKey.get(table.key);
      const seen = `${table.document} ${table.chapterId} p${table.pages.join(',')}`;
      if (entry) entry.seenIn.push(seen);
      else byKey.set(table.key, { ...table, seenIn: [seen] });
    }
    writeFileSync(inventoryPath, `${JSON.stringify([...byKey.values()], null, 2)}\n`);
    console.log(`版面のまま残った表: ${verbatimTables.length} 件（key ${byKey.size} 種類）→ ${inventoryPath}`);
  }
  if (failed > 0) process.exitCode = 1;
}

if (isCliEntry(import.meta.url)) main();

export { renderChapter, summarizeChapter };
