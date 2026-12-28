#!/usr/bin/env node
/**
 * check-standard-articles.mjs — 構造化章記事（レイヤー2）の生成物を 21 検査で検証する。
 *
 *   node scripts/checks/check-standard-articles.mjs                # 設定 build.documents を検査
 *   node scripts/checks/check-standard-articles.mjs chubu/common   # 対象を明示
 *   node scripts/checks/check-standard-articles.mjs --json         # 機械可読出力
 *
 * 終了コード:
 *   0 = 全検査 PASS（WARN のみも 0）
 *   1 = 検査で違反を検出（FAIL）
 *   2 = 検査不成立（対象文書ゼロ・manifest 不在・原典欠落など「1 件も検査できていない」状態）
 *
 * なぜ 2 を分けるか: 「異常 0 件」と「1 件も検査していない」は出力が同じ緑になりやすく、
 * 後者は事故を隠す。各検査は必ず「何件検査したか」を出力し、対象ゼロは PASS と呼ばない。
 *
 * この検査器は生成物・パーサーを一切書き換えない（read-only）。
 *
 * npm run check-standard-articles — 上の 21 検査（本文の取りこぼし0・全ページ割当・条番号整合・見出しレベル・SHA-256 一致・重複 indexable・**catalog 72 文書の被覆と除外理由の実データ検証**・表の可逆性・**章ごとの OGP 被覆**・節ページの切り出し・**読める形（版面のまま残った表は文書別の verbatimTables 基準以下・文の途中の改行・表から外れた断片は基準以下／壊れた表 0）**・**図の SourceRef と、表の領域・組み直した表の中に出た図のキャプション（太字で図の番号を持つもの・DN-0881）ごとに原本から切り出した画像（台帳 content/sources/standards/{agency}/{document}/figures.json・scripts/lib/standards-figures.mjs・DN-0865）**。exit 2=検査不成立）
 */

import { prepareGroupedTable, projectGroupedChapter, groupedCoverageErrors, groupedArtifact } from '../lib/standards-grouped-tables.mjs';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  ARTICLES_ROOT,
  LIBRARY_ROOT,
  analyzeDocument,
  getCatalog,
  loadDocumentPages,
  repairLibraryChouon,
  loadOverrides,
  loadTableOverrides,
  patterns,
  variantsOf,
} from '../lib/standards-structure.mjs';
import { loadManifest as loadAssetManifest } from '../lib/asset-storage.mjs';
import { datasetPath } from '../lib/datasets.mjs';
import { chapterPreambleText, sectionPageMarkdown, splitChapterBySection } from '../../src/lib/standards-section-split.mjs';
import { stripAmendmentBlocks } from '../lib/standards-amendments.mjs';
import { figureImagePath, figureImageSrc, figureKey, figureRefsOf, isAnchoredFigure, isTableGroupFigure, loadFigureLedger, tableFiguresOf, validateFigureEntry } from '../lib/standards-figures.mjs';
import { isCliEntry } from '../lib/cli-run.mjs';

const sha256 = (value) => createHash('sha256').update(value).digest('hex');

// catalog / manifest のハッシュ・バイト数は git が保存する LF 基準で記録されている。
// autocrlf の作業ツリー（Windows）は CRLF で展開されるため、実体をそのまま数えると
// 中身が同一でも構造的に必ず不一致になる（＝偽赤）。比較の前に LF へ正規化する。
const toLf = (value) => {
  const text = Buffer.isBuffer(value) ? value.toString('utf8') : value;
  return Buffer.from(text.split('\r\n').join('\n'), 'utf8');
};

/** 検査の定義。INCONCLUSIVE を作るときも同じ並びで 12 件返せるようにここを唯一の並び順とする。 */
const CHECK_DEFS = [
  { id: 1, name: '本文の取りこぼしゼロ' },
  { id: 2, name: '全ページ割当' },
  { id: 3, name: '除去の監査記録' },
  { id: 4, name: '章・節番号の重複と逆行' },
  { id: 5, name: '見出しレベルの飛び越しなし' },
  { id: 6, name: 'U+FFFD ゼロ' },
  { id: 7, name: '原典ページリンクが有効' },
  { id: 8, name: 'sourcePages が実在' },
  { id: 9, name: 'source SHA-256 が catalog と一致' },
  { id: 10, name: 'outputSha256 が記録され一致' },
  { id: 11, name: '未処理行・低確信行なし' },
  { id: 12, name: '同一章の重複 indexable なし（全文書横断）' },
  { id: 13, name: 'catalog 全文書の被覆と除外理由の実証（全文書横断）' },
  { id: 14, name: '表の復元が台帳と一致し GFM が可逆' },
  { id: 15, name: '章ごとの OGP 画像がそろっている' },
  { id: 16, name: '節ページの切り出しが台帳と一致' },
  { id: 17, name: '文の途中で段落が切れていない（基準以下）' },
  { id: 18, name: '表から外れた断片が増えていない（基準以下）' },
  { id: 19, name: '壊れた表（見出しも中身も空・全行が空の列）が無い' },
  { id: 20, name: '図の SourceRef・表の領域の図のキャプションごとに原本から切り出した画像がある' },
  { id: 21, name: 'grouped表示・検索全文が解決済み全セルを保持' },
];

const PASS = 'PASS';
const WARN = 'WARN';
const FAIL = 'FAIL';
const INCONCLUSIVE = 'INCONCLUSIVE';

/**
 * 検査 1 件の結果を組み立てる。
 * checked が 0 のときに黙って PASS を返さないよう、呼び出し側で必ず不成立を明示させる。
 */
function result(def, { status, checked, unit, violations = [], notes = [] }) {
  return { id: def.id, name: def.name, status, checked, unit, violations, notes };
}

/** 違反が 1 件でもあれば FAIL、警告だけなら WARN。 */
function verdict(violations, warnings) {
  if (violations.length > 0) return FAIL;
  if (warnings.length > 0) return WARN;
  return PASS;
}

// ---- 入力の読み込み -------------------------------------------------------

function readManifest(agencyId, documentId) {
  const path = join(ARTICLES_ROOT, agencyId, documentId, 'manifest.json');
  if (!existsSync(path)) throw new Error(`manifest.json が無い: ${path}（先に build-standard-articles.mjs を回す）`);
  const raw = readFileSync(path, 'utf8');
  return { path, raw, manifest: JSON.parse(raw) };
}

// 下流の検査は見出し・GFM 表を `\n` 前提の regex で数える。autocrlf の作業ツリーでは
// 行末の `\r` が残って軒並み 0 件になる（＝中身は正しいのに構造的に必ず赤い）ので、
// 読み込みの一箇所で LF へ正規化する。ハッシュ・バイト数も LF 基準で記録されている。
function readChapterFile(agencyId, documentId, file) {
  const path = join(ARTICLES_ROOT, agencyId, documentId, file);
  if (!existsSync(path)) return { path, text: null };
  return { path, text: toLf(readFileSync(path, 'utf8')).toString('utf8') };
}

/**
 * 見出し行を抜き出す。コードブロック（原文レイアウトの表）の中には
 * `#` で始まる行が現れうるので、フェンスの内側は必ず除外する。
 */
function parseHeadings(text) {
  const headings = [];
  let fence = null;
  text.split('\n').forEach((line, index) => {
    const fenceMatch = line.match(/^(`{3,}|~{3,})(.*)$/);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      const length = fenceMatch[1].length;
      if (fence === null) fence = { marker, length };
      else if (marker === fence.marker && length >= fence.length && fenceMatch[2].trim() === '') fence = null;
      return;
    }
    if (fence !== null) return;
    const heading = line.match(/^(#{1,6})\s+(\S.*)$/);
    if (heading) headings.push({ line: index + 1, level: heading[1].length, text: heading[2].trim() });
  });
  return headings;
}

/** U+FFFD の出現位置（行番号）を返す。文字化けは 1 件でも公開事故なので位置まで出す。 */
function findReplacementChars(text) {
  const hits = [];
  text.split('\n').forEach((line, index) => {
    if (line.includes('�')) hits.push({ line: index + 1, text: line.trim().slice(0, 80) });
  });
  return hits;
}

// ---- 各検査 ---------------------------------------------------------------

/**
 * 1. 本文の取りこぼしゼロ。
 * manifest の自己申告は信じず analyzeDocument を実走させ、行会計（割当 + 除去 = 本文行）を
 * 再計算したうえで manifest と突合する。台帳だけ直して実体がズレる事故を検出する。
 */
function checkLineAccounting(def, { manifest, analysis }) {
  const violations = [];
  const a = analysis.audit;
  if (a.bodyLineTotal === 0) {
    return result(def, {
      status: INCONCLUSIVE,
      checked: 0,
      unit: '行',
      violations: ['本文行が 0 行。原典を読めていないので検査が成立しない'],
    });
  }
  if (a.assignedLines + a.removedLines !== a.bodyLineTotal) {
    violations.push(
      `再計算の行会計が合わない: 割当 ${a.assignedLines} + 除去 ${a.removedLines} = ${a.assignedLines + a.removedLines} ≠ 本文 ${a.bodyLineTotal}`,
    );
  }
  if (a.unassignedLines !== 0) violations.push(`未割当行 ${a.unassignedLines} 行（再計算値）`);
  if (manifest.audit.unassignedLines !== 0) violations.push(`manifest.audit.unassignedLines = ${manifest.audit.unassignedLines}`);
  for (const key of ['totalPages', 'frontMatterPages', 'bodyPages', 'bodyLineTotal', 'assignedLines', 'removedLines', 'unassignedLines']) {
    if (manifest.audit[key] !== a[key]) {
      violations.push(`manifest.audit.${key} = ${manifest.audit[key]} だが再解析は ${a[key]}（台帳と実体のドリフト）`);
    }
  }
  return result(def, { status: verdict(violations, []), checked: a.bodyLineTotal, unit: '行', violations });
}

/**
 * 2. 全ページ割当。
 * PDF の全ページが「前付け」か「いずれかの章」にちょうど 1 回だけ現れることを数え上げる。
 * 欠落（どこにも無いページ＝黙って落ちた本文）と重複（2 章に跨って数えたページ）を両方出す。
 */
function checkPageCoverage(def, { manifest, analysis }) {
  const violations = [];
  const total = manifest.pages;
  if (!Number.isInteger(total) || total <= 0) {
    return result(def, { status: INCONCLUSIVE, checked: 0, unit: 'ページ', violations: [`manifest.pages が不正: ${total}`] });
  }

  const counts = new Map();
  const owners = new Map();
  const bump = (page, owner) => {
    counts.set(page, (counts.get(page) ?? 0) + 1);
    owners.set(page, [...(owners.get(page) ?? []), owner]);
  };

  const front = manifest.frontMatter;
  if (front.pageCount > 0) {
    if (front.firstPage === null || front.lastPage === null) {
      violations.push(`前付け ${front.pageCount} ページなのに firstPage/lastPage が null`);
    } else {
      const span = front.lastPage - front.firstPage + 1;
      // 前付けはページ配列を持たないので連続前提で展開する。連続でなければ展開自体が誤りなので止める。
      if (span !== front.pageCount) violations.push(`前付けが連続でない: ${front.firstPage}-${front.lastPage} は ${span} ページだが pageCount ${front.pageCount}`);
      for (let p = front.firstPage; p <= front.lastPage; p += 1) bump(p, '前付け');
    }
  }
  // 目次（outline）で中扉・目次として章に入れなかった本文途中のページ（再解析と一致すること）
  for (const p of front.outlinePages ?? []) bump(p, '中扉・目次');
  if ((front.outlinePages ?? []).join(',') !== (analysis.frontMatter.outlinePages ?? []).join(',')) {
    violations.push(`中扉・目次のページが再解析と不一致: manifest ${(front.outlinePages ?? []).join(',')} / 再解析 ${(analysis.frontMatter.outlinePages ?? []).join(',')}`);
  }
  // 再解析の前付けページ集合と一致するか（manifest の範囲表記だけを信じない）
  const analysisFront = new Set(analysis.frontMatter.pages);
  if (analysisFront.size !== front.pageCount) {
    violations.push(`前付けページ数が再解析と不一致: manifest ${front.pageCount} / 再解析 ${analysisFront.size}`);
  }

  for (const chapter of manifest.chapters) {
    for (const page of chapter.sourcePages) bump(page, chapter.chapterId);
  }
  // 本文中の見出しで章を切った文書は、章がページの途中で替わる。共有を認めるのは、そのページを
  // 持つ章が manifest の並びで連続し、前の章はそのページで終わり、後の章はそのページで始まり、
  // 間の章はそのページだけに収まる場合だけ（それ以外の重複は割り当ての誤り）
  const order = new Map(manifest.chapters.map((chapter, i) => [chapter.chapterId, i]));
  const byId = new Map(manifest.chapters.map((chapter) => [chapter.chapterId, chapter]));
  const isBoundary = (p) => {
    if (!['headings', 'outline'].includes(manifest.chapterSource)) return false;
    const list = (owners.get(p) ?? []).filter((id) => byId.has(id));
    if (list.length !== (owners.get(p) ?? []).length) return false;
    return list.every((id, i) => {
      const chapter = byId.get(id);
      if (i > 0 && order.get(id) !== order.get(list[i - 1]) + 1) return false;
      if (i < list.length - 1 && chapter.lastPage !== p) return false;
      if (i > 0 && chapter.firstPage !== p) return false;
      return true;
    });
  };

  const missing = [];
  const duplicated = [];
  let shared = 0;
  for (let p = 1; p <= total; p += 1) {
    const count = counts.get(p) ?? 0;
    if (count === 0) missing.push(p);
    else if (count > 1 && isBoundary(p)) shared += 1;
    // 中扉・目次（outline の front）が章の途中のページで始まる・終わるときは、そのページを中扉と章が分け合う
    else if (count === 2 && owners.get(p).includes('中扉・目次') && owners.get(p).some((id) => byId.get(id)?.firstPage === p || byId.get(id)?.lastPage === p)) shared += 1;
    else if (count > 1) duplicated.push(`p${p} は ${count} 箇所（${owners.get(p).join(', ')}）`);
  }
  const outOfRange = [...counts.keys()].filter((p) => p < 1 || p > total);
  if (missing.length > 0) violations.push(`どこにも割り当たっていないページ ${missing.length} 件: ${missing.slice(0, 20).join(', ')}${missing.length > 20 ? ' …' : ''}`);
  for (const dup of duplicated.slice(0, 20)) violations.push(`重複割当: ${dup}`);
  if (duplicated.length > 20) violations.push(`… 重複割当 ほか ${duplicated.length - 20} 件`);
  if (outOfRange.length > 0) violations.push(`範囲外ページ ${outOfRange.length} 件: ${outOfRange.slice(0, 10).join(', ')}`);

  const notes = shared ? [`章の境目で前後の章が共有するページ ${shared} 件（本文中の見出しで章を切った文書）`] : [];
  return result(def, { status: verdict(violations, []), checked: total, unit: 'ページ', violations, notes });
}

/**
 * 3. 除去の監査記録。
 * 柱・印刷ページ番号は本文全ページから必ず 1 本ずつ除去される（実測 582/582）。
 * 記録が本文ページ数と一致しない、あるいは 0 件なら「除去を検査していない」ので FAIL。
 */
function checkRemovalAudit(def, { manifest, analysis }) {
  const violations = [];
  const bodyPages = manifest.audit.bodyPages;
  const headers = manifest.audit.removedRunningHeaders;
  const prints = manifest.audit.removedPrintPageNumbers;
  if (!bodyPages) {
    return result(def, { status: INCONCLUSIVE, checked: 0, unit: '除去記録', violations: ['本文ページが 0。除去の検査が成立しない'] });
  }
  // 本文中の見出しで章を切った文書は柱を持たない（定型の行を持つ文書でも全ページには無い）。
  // 柱の件数は本文ページ数以下であることと、再解析との一致だけを見る
  // 目次（outline）で切った文書も同じ。印刷ページ番号を一部のページにしか刷っていない文書（設定
  // printPageRequired: false）は、件数が本文ページ数以下であることと再解析との一致だけを見る
  const headingsDocument = ['headings', 'outline'].includes(manifest.chapterSource);
  const printOptional = manifest.printPageRequired === false;
  if (headers === 0 && !headingsDocument) violations.push('柱の除去記録が 0 件（除去した実体が記録されていない）');
  if (prints === 0 && !printOptional) violations.push('印刷ページ番号の除去記録が 0 件（除去した実体が記録されていない）');
  if (headingsDocument ? headers > bodyPages : headers !== bodyPages) violations.push(`柱の除去記録 ${headers} 件 ≠ 本文 ${bodyPages} ページ`);
  if (printOptional ? prints > bodyPages : prints !== bodyPages) violations.push(`印刷ページ番号の除去記録 ${prints} 件 ≠ 本文 ${bodyPages} ページ`);
  if (analysis.removed.runningHeaders.length !== headers) {
    violations.push(`柱の除去記録が再解析と不一致: manifest ${headers} / 再解析 ${analysis.removed.runningHeaders.length}`);
  }
  if (analysis.removed.printPageNumbers.length !== prints) {
    violations.push(`印刷ページ番号の除去記録が再解析と不一致: manifest ${prints} / 再解析 ${analysis.removed.printPageNumbers.length}`);
  }
  return result(def, {
    status: verdict(violations, []),
    checked: headers + prints,
    unit: `除去記録（柱 ${headers} + 印刷ページ番号 ${prints}・本文 ${bodyPages}p）`,
    violations,
  });
}

/**
 * 4. 章・節番号の重複と逆行。
 * 番号の逆行・重複は柱の読み違いか章の切り直し失敗を意味する（構造が壊れている証拠）。
 * 欠番は原典側が飛ばしている可能性があるので WARN に留める。
 */
function checkNumbering(def, { manifest }) {
  const violations = [];
  const warnings = [];
  const chapters = manifest.chapters;
  if (chapters.length === 0) {
    return result(def, { status: INCONCLUSIVE, checked: 0, unit: '章', violations: ['章が 0 件。番号検査が成立しない'] });
  }

  const seen = new Map();
  for (const chapter of chapters) {
    if (seen.has(chapter.chapterId)) violations.push(`chapterId 重複: ${chapter.chapterId}`);
    seen.set(chapter.chapterId, true);
    const expectedId = `${chapter.bookNumber}-${chapter.chapterNumber}`;
    if (chapter.chapterId !== expectedId) violations.push(`chapterId ${chapter.chapterId} が 編-章 ${expectedId} と不一致`);
  }

  const lastByBook = new Map();
  for (const chapter of chapters) {
    const prev = lastByBook.get(chapter.bookNumber);
    if (prev !== undefined && chapter.chapterNumber <= prev) {
      violations.push(`第${chapter.bookNumber}編の章番号が単調増加でない: ${prev} → ${chapter.chapterNumber}`);
    }
    lastByBook.set(chapter.bookNumber, chapter.chapterNumber);
  }

  // 節を持たない章の要綱の条（`第1 目的`）は編の中で 1 から連番になる。飛び・戻りは、本文中の
  // `第N` で始まる行（折り返しの続き・抜き書き）を条に取り違えた証拠なので止める
  const lastArticleByBook = new Map();
  for (const chapter of chapters) {
    for (const article of chapter.articles ?? []) {
      const number = Number(String(article.number).replace(/^第/, ''));
      const prev = lastArticleByBook.get(chapter.bookNumber) ?? 0;
      // 第1 からのやり直しは同じ編の中の別の要綱・別の編（公衆災害防止対策要綱の建築工事等編）
      if (number !== prev + 1 && number !== 1) violations.push(`${chapter.chapterId}: 条「${article.number} ${article.title}」が連番でない（直前 第${prev}）`);
      lastArticleByBook.set(chapter.bookNumber, number);
    }
  }

  // 特記仕様書・地方独自（role=companion）は共通仕様書との差分の節だけを載せるので、節の欠番・
  // 第1節から始まらない・節の無い章は原本どおり。注記に残し WARN にしない（逆行・重複は違反のまま）
  const gaps = manifest.documentRole === 'common' ? warnings : [];
  const gapNotes = gaps === warnings ? null : gaps;
  let sectionCount = 0;
  for (const chapter of chapters) {
    const numbers = chapter.sections.map((s) => s.number);
    sectionCount += numbers.length;
    if (numbers.length === 0) {
      gaps.push(`${chapter.chapterId}: 節が 0 件`);
      continue;
    }
    if (numbers[0] !== 1) gaps.push(`${chapter.chapterId}: 節が第${numbers[0]}節から始まる（第1節が欠番）`);
    for (let i = 1; i < numbers.length; i += 1) {
      if (numbers[i] <= numbers[i - 1]) {
        violations.push(`${chapter.chapterId}: 節番号が逆行・重複 ${numbers[i - 1]} → ${numbers[i]}`);
      } else if (numbers[i] !== numbers[i - 1] + 1) {
        gaps.push(`${chapter.chapterId}: 節番号に欠番 ${numbers[i - 1]} → ${numbers[i]}`);
      }
    }
  }

  return result(def, {
    status: verdict(violations, warnings),
    checked: chapters.length + sectionCount,
    unit: `番号（章 ${chapters.length} + 節 ${sectionCount}）`,
    violations,
    notes: gapNotes ? [...warnings, ...gapNotes.map((note) => `差分だけを載せる文書: ${note}`)] : warnings,
  });
}

/**
 * 5. 見出しレベルの飛び越しなし。
 * ページ側が H1（章タイトル）を描画するので本文の起点は H2。H2→H4 のような飛びは
 * 見出し階層の破綻＝目次と読み手の階層認識が壊れる。実ファイルを読んで判定する。
 */
function checkHeadingLevels(def, { manifest, agencyId, documentId }) {
  const violations = [];
  let checked = 0;
  for (const chapter of manifest.chapters) {
    const { path, text } = readChapterFile(agencyId, documentId, chapter.file);
    if (text === null) {
      violations.push(`${chapter.file}: ファイルが無い（${path}）`);
      continue;
    }
    const headings = parseHeadings(text);
    // 設定で条の見出しを止めた章（plainArticles・要綱の見直し内容の説明資料）は見出しを持たないのが正しい
    // 目次（outline）で切った手引き・様式集の章は節・条・項を持たないのが原本どおり（章の始まりは outline が検査済み）
    if (headings.length === 0 && !chapter.bodyless && !chapter.plainArticles && manifest.chapterSource !== 'outline') violations.push(`${chapter.file}: 見出しが 1 件も無い`);
    checked += headings.length;
    // ページ側の H1 を親とみなすので直前レベルの初期値は 1。
    let previous = 1;
    for (const heading of headings) {
      if (heading.level > previous + 1) {
        violations.push(`${chapter.file}:${heading.line} H${previous} → H${heading.level} の飛び越し（${heading.text.slice(0, 40)}）`);
      }
      previous = heading.level;
    }
  }
  if (checked === 0) {
    return result(def, { status: INCONCLUSIVE, checked: 0, unit: '見出し', violations: [...violations, '見出しを 1 件も読めていない'] });
  }
  return result(def, { status: verdict(violations, []), checked, unit: '見出し', violations });
}

/**
 * 6. U+FFFD ゼロ。
 * 文字化けは PDF 抽出・エンコーディングの取りこぼしの唯一の可視痕跡なので、
 * manifest と全章 .md の両方を走査する。
 */
function checkReplacementChars(def, { manifest, manifestRaw, manifestPath, agencyId, documentId }) {
  const violations = [];
  let files = 0;
  const scan = (label, text) => {
    files += 1;
    for (const hit of findReplacementChars(text)) {
      violations.push(`${label}:${hit.line} U+FFFD（${hit.text}）`);
    }
  };
  scan(manifestPath, manifestRaw);
  for (const chapter of manifest.chapters) {
    const { path, text } = readChapterFile(agencyId, documentId, chapter.file);
    if (text === null) {
      violations.push(`${chapter.file}: ファイルが無い（${path}）`);
      continue;
    }
    scan(chapter.file, text);
  }
  if (files === 0) {
    return result(def, { status: INCONCLUSIVE, checked: 0, unit: 'ファイル', violations: ['走査できたファイルが 0 件'] });
  }
  return result(def, { status: verdict(violations, []), checked: files, unit: 'ファイル', violations });
}

/**
 * 7. 原典ページリンクが有効。
 * <SourceRef> は「表を GFM へ復元しない」判断の代償として置いた原本への逃げ道なので、
 * 指すページが章の担当範囲内かつ catalog の part に実在しなければ意味を成さない。
 */
function checkSourceRefs(def, { manifest, document, agencyId, documentId, overrides }) {
  const violations = [];
  const partOf = (page) => document.parts.find((p) => page >= p.firstPage && page <= p.lastPage);
  let refs = 0;

  for (const chapter of manifest.chapters) {
    const { text } = readChapterFile(agencyId, documentId, chapter.file);
    if (text === null) continue; // ファイル欠落は検査 5/6 が FAIL にする
    const pageSet = new Set(chapter.sourcePages);
    for (const match of text.matchAll(/<SourceRef\s+[^>]*pages="([^"]*)"[^>]*\/>/g)) {
      refs += 1;
      const value = match[1];
      const parsed = value.match(/^(\d+)(?:-(\d+))?$/);
      if (!parsed) {
        violations.push(`${chapter.file}: SourceRef pages="${value}" が数値または範囲として読めない`);
        continue;
      }
      const from = Number(parsed[1]);
      const to = parsed[2] === undefined ? from : Number(parsed[2]);
      if (from > to) {
        violations.push(`${chapter.file}: SourceRef pages="${value}" の始点が終点より後`);
        continue;
      }
      // 単一ページ指定（pages="98"）で同じ違反を 2 回出さないよう端点を畳む
      for (const page of from === to ? [from] : [from, to]) {
        if (!pageSet.has(page)) {
          violations.push(`${chapter.file}: SourceRef pages="${value}" の p${page} が章の sourcePages(${chapter.firstPage}-${chapter.lastPage}) の外`);
          continue;
        }
        const part = partOf(page);
        if (!part) {
          violations.push(`${chapter.file}: SourceRef pages="${value}" の p${page} が catalog のどの part 範囲にも無い`);
        } else if (!chapter.sourceParts.includes(part.slug)) {
          violations.push(`${chapter.file}: SourceRef pages="${value}" の p${page} は ${part.slug} 由来だが章の sourceParts(${chapter.sourceParts.join(',')}) に無い`);
        }
      }
    }
  }

  // SourceRef は表・図に付く。表を持たないと宣言した文書（設定 noTables）は 0 件が正しい（宣言の検査は 14）
  const noTables = overrides?.documents?.[`${agencyId}/${documentId}`]?.noTables;
  if (refs === 0 && noTables) {
    return result(def, { status: PASS, checked: manifest.chapters.length, unit: `章（SourceRef 0 件・表を持たない文書と設定 noTables で宣言）`, violations });
  }
  if (refs === 0) {
    // 1 件も SourceRef が無い＝原典への逃げ道を検査できていない。緑にしない。
    return result(def, {
      status: INCONCLUSIVE,
      checked: 0,
      unit: 'SourceRef',
      violations: ['SourceRef が 1 件も無い。原典ページリンクを 1 件も検査できていないので PASS にしない'],
    });
  }
  return result(def, { status: verdict(violations, []), checked: refs, unit: 'SourceRef', violations });
}

/**
 * 20. 図の SourceRef・表の領域の図のキャプションごとに画像がある（DN-0865・DN-0881）。
 * 原本で画像になっている図・表（テキスト層にキャプションしか無いもの）は、原本のページ画像から切り出した webp を
 * キャプションと SourceRef の間に置く。台帳（content/sources/standards/{agency}/{document}/figures.json）・
 * 章記事の <ArticleImage>・img/ の実体の 3 つが 1 対 1 で合っていることを見る。
 * 表の領域・組み直した表の中に出た図のキャプション（太字の 1 行で図の番号を持つもの・DN-0881）も同じく数え、
 * キャプションの直後に画像があることを見る（台帳の sourceRef はその表の SourceRef のページ）。
 */
function checkFigures(def, { manifest, agencyId, documentId, overrides }) {
  const standardTitles = overrides?.documents?.[`${agencyId}/${documentId}`]?.standardFigureTitles === true;
  const documentKey = `${agencyId}/${documentId}`;
  const violations = [];
  const ledger = loadFigureLedger(documentKey);
  const entries = ledger?.figures ?? [];
  const byKey = new Map();
  for (const entry of entries) {
    const key = figureKey(entry.chapterId, entry.sourceRef, entry.caption);
    for (const problem of validateFigureEntry(entry)) violations.push(`台帳 ${entry.chapterId} p${entry.sourceRef}「${entry.caption}」: ${problem}`);
    if (byKey.has(key)) violations.push(`台帳 ${entry.chapterId} p${entry.sourceRef}「${entry.caption}」が 2 件ある`);
    byKey.set(key, entry);
  }
  const used = new Set();
  let refs = 0;
  let images = 0;
  for (const chapter of manifest.chapters) {
    const { text } = readChapterFile(agencyId, documentId, chapter.file);
    if (text === null) continue; // ファイル欠落は検査 5/6 が FAIL にする
    for (const ref of figureRefsOf(text, { standardTitles })) {
      refs += 1;
      const where = `${chapter.file}:${ref.line} 図「${ref.caption ?? '（キャプションなし）'}」p${ref.sourceRef}${ref.inTable ? '（表の領域）' : ''}`;
      if (ref.inTable && ref.sourceRef === null) {
        violations.push(`${where}: 後ろに表の SourceRef が無い（台帳のページを決められない）`);
        continue;
      }
      if (!ref.file) {
        violations.push(`${where}: 画像が無い（原本のページ画像から切り出して台帳に足す）`);
        continue;
      }
      const entry = ref.caption === null ? null : byKey.get(figureKey(chapter.chapterId, ref.sourceRef, ref.caption));
      if (!entry) violations.push(`${where}: 台帳に無い図の画像 ${ref.file}`);
      else {
        used.add(entry);
        if (entry.file !== ref.file) violations.push(`${where}: 画像 ${ref.file} が台帳の ${entry.file} と違う`);
      }
      if (!existsSync(figureImagePath(documentKey, ref.file))) violations.push(`${where}: img/${ref.file} の実体が無い`);
      else images += 1;
    }
  }
  // 表の「測定箇所」の欄の図（tableGroup）は、章記事でなく grouped の表示に 1 回だけ出る
  const presentationOf = new Map(manifest.chapters.filter((ch) => ch.presentationFile).map((ch) => [ch.chapterId, ch.presentationFile]));
  for (const entry of entries.filter(isTableGroupFigure)) {
    refs += 1;
    used.add(entry);
    const where = `台帳 ${entry.chapterId} p${entry.sourceRef}「${entry.caption}」`;
    const { text } = presentationOf.has(entry.chapterId) ? readChapterFile(agencyId, documentId, presentationOf.get(entry.chapterId)) : { text: null };
    const count = text === null ? 0 : text.split(figureImageSrc(documentKey, entry.file)).length - 1;
    if (count !== 1) violations.push(`${where}: 表の表示に ${count} 回出ている（1 回のはず。tableGroup の番号を確かめる）`);
    if (!existsSync(figureImagePath(documentKey, entry.file))) violations.push(`${where}: img/${entry.file} の実体が無い`);
    else if (count === 1) images += 1;
  }
  // 置き場所を行で指す図（anchor）は、章記事に 1 回だけ出る（場所は生成器が決め、行が無ければ生成が止まる）
  for (const entry of entries.filter(isAnchoredFigure)) {
    refs += 1;
    used.add(entry);
    const where = `台帳 ${entry.chapterId} p${entry.sourceRef}「${entry.caption}」`;
    const chapter = manifest.chapters.find((ch) => ch.chapterId === entry.chapterId);
    const { text } = chapter ? readChapterFile(agencyId, documentId, chapter.file) : { text: null };
    const count = text === null ? 0 : text.split(`"${figureImageSrc(documentKey, entry.file)}"`).length - 1;
    if (count !== 1) violations.push(`${where}: 章記事に ${count} 回出ている（1 回のはず。章記事を作り直す）`);
    if (!existsSync(figureImagePath(documentKey, entry.file))) violations.push(`${where}: img/${entry.file} の実体が無い`);
    else if (count === 1) images += 1;
  }
  for (const entry of entries) {
    if (!used.has(entry)) violations.push(`台帳 ${entry.chapterId} p${entry.sourceRef}「${entry.caption}」が章記事のどの図にも当たらない（キャプション・ページが変わった疑い）`);
  }
  if (refs === 0 && entries.length === 0) {
    return result(def, { status: PASS, checked: manifest.chapters.length, unit: '章（図の SourceRef 0 件・台帳なし）', violations });
  }
  return result(def, {
    status: verdict(violations, []),
    checked: refs,
    unit: `図の SourceRef（画像あり ${images}・台帳 ${entries.length}）`,
    violations,
  });
}

/**
 * 8. sourcePages が実在。
 * 章が主張するページ・part が catalog の実体に無ければ、原典へ戻る経路が絵に描いた餅になる。
 * part を主張しながら 1 ページも使っていない場合も台帳の嘘なので出す。
 */
function checkSourcePages(def, { manifest, document }) {
  const violations = [];
  const slugs = new Map(document.parts.map((p) => [p.slug, p]));
  let checkedPages = 0;
  let checkedParts = 0;

  for (const chapter of manifest.chapters) {
    checkedPages += chapter.sourcePages.length;
    checkedParts += chapter.sourceParts.length;
    if (chapter.sourcePages.length === 0) violations.push(`${chapter.chapterId}: sourcePages が空`);
    for (const slug of chapter.sourceParts) {
      if (!slugs.has(slug)) violations.push(`${chapter.chapterId}: sourceParts の ${slug} が catalog に無い`);
    }
    const used = new Set();
    for (const page of chapter.sourcePages) {
      if (page < 1 || page > document.pages) {
        violations.push(`${chapter.chapterId}: p${page} が文書のページ範囲 1-${document.pages} の外`);
        continue;
      }
      const owner = chapter.sourceParts
        .map((slug) => slugs.get(slug))
        .find((part) => part && page >= part.firstPage && page <= part.lastPage);
      if (!owner) {
        violations.push(`${chapter.chapterId}: p${page} が sourceParts(${chapter.sourceParts.join(',')}) のページ範囲に含まれない`);
        continue;
      }
      used.add(owner.slug);
    }
    for (const slug of chapter.sourceParts) {
      if (slugs.has(slug) && !used.has(slug)) violations.push(`${chapter.chapterId}: sourceParts の ${slug} を 1 ページも使っていない`);
    }
  }

  if (checkedPages === 0) {
    return result(def, { status: INCONCLUSIVE, checked: 0, unit: 'ページ参照', violations: ['sourcePages が 1 件も無い'] });
  }
  return result(def, {
    status: verdict(violations, []),
    checked: checkedPages + checkedParts,
    unit: `ページ参照（sourcePages ${checkedPages} + sourceParts ${checkedParts}）`,
    violations,
  });
}

/**
 * 9. source SHA-256 が catalog と一致。
 * 原典（レイヤー1）が書き換わったのに章記事だけ古いまま、という最悪のドリフトを止める。
 * catalog の自己申告も信じず part ファイルの実体から再計算する。
 */
function checkSourceHashes(def, { manifest, document }) {
  const violations = [];
  if (manifest.catalogSourceSha256 !== document.sourceSha256) {
    violations.push(`catalogSourceSha256 が catalog と不一致: manifest ${manifest.catalogSourceSha256} / catalog ${document.sourceSha256}`);
  }
  for (const part of document.parts) {
    const path = join(LIBRARY_ROOT, part.file);
    if (!existsSync(path)) {
      violations.push(`${part.slug}: 原典ファイルが無い（${path}）`);
      continue;
    }
    const buffer = toLf(readFileSync(path));
    const actual = sha256(buffer);
    if (actual !== part.sha256) violations.push(`${part.slug}: sha256 不一致（実体 ${actual} / catalog ${part.sha256}）`);
    if (buffer.length !== part.bytes) violations.push(`${part.slug}: bytes 不一致（実体 ${buffer.length} / catalog ${part.bytes}）`);
  }
  const checked = 1 + document.parts.length;
  if (document.parts.length === 0) {
    return result(def, { status: INCONCLUSIVE, checked: 0, unit: 'ハッシュ', violations: ['catalog に part が 1 件も無い'] });
  }
  return result(def, {
    status: verdict(violations, []),
    checked,
    unit: `ハッシュ（文書 1 + part ${document.parts.length}）`,
    violations,
  });
}

/**
 * 10. outputSha256 が記録され一致。
 * 生成物を手で直して台帳を放置する（あるいは逆）ドリフトを検出する唯一の手段。
 * 未記録は「検査していない」と同義なので FAIL にする。
 */
function checkOutputHashes(def, { manifest, agencyId, documentId }) {
  const violations = [];
  let checked = 0;
  for (const chapter of manifest.chapters) {
    checked += 1;
    if (!chapter.outputSha256) {
      violations.push(`${chapter.chapterId}: outputSha256 が未記録`);
      continue;
    }
    const { path, text } = readChapterFile(agencyId, documentId, chapter.file);
    if (text === null) {
      violations.push(`${chapter.file}: ファイルが無い（${path}）`);
      continue;
    }
    const normalized = toLf(text);
    const actual = sha256(normalized);
    if (actual !== chapter.outputSha256) {
      violations.push(`${chapter.file}: outputSha256 不一致（実体 ${actual} / manifest ${chapter.outputSha256}）`);
    }
    const bytes = normalized.length;
    if (chapter.outputBytes !== undefined && bytes !== chapter.outputBytes) {
      violations.push(`${chapter.file}: outputBytes 不一致（実体 ${bytes} / manifest ${chapter.outputBytes}）`);
    }
  }
  if (checked === 0) {
    return result(def, { status: INCONCLUSIVE, checked: 0, unit: '章', violations: ['章が 0 件。生成物の照合が成立しない'] });
  }
  return result(def, { status: verdict(violations, []), checked, unit: '章', violations });
}

/**
 * 11. 未処理行・低確信行なし。
 * パーサーが「判定できなかった」と自己申告した行を残したまま緑にしない。
 * 件数だけでなく内訳（kind 別）を必ず出して、どこを見に行けばよいかを示す。
 */
function checkRejects(def, { manifest, analysis }) {
  const violations = [];
  const summarize = (entries) => {
    const byKind = new Map();
    for (const entry of entries) byKind.set(entry.kind, (byKind.get(entry.kind) ?? 0) + 1);
    return [...byKind.entries()].map(([kind, count]) => `${kind} ${count} 件`).join(' / ');
  };

  if (manifest.rejects.length > 0) {
    violations.push(`rejects ${manifest.rejects.length} 件（${summarize(manifest.rejects)}）`);
    for (const entry of manifest.rejects.slice(0, 10)) {
      violations.push(`  rejects p${entry.page} ${entry.kind}: ${entry.detail ?? entry.text ?? ''}`);
    }
  }
  if (manifest.reviewQueue.length > 0) {
    violations.push(`reviewQueue ${manifest.reviewQueue.length} 件（${summarize(manifest.reviewQueue)}）`);
    for (const entry of manifest.reviewQueue.slice(0, 10)) {
      violations.push(`  reviewQueue p${entry.page} ${entry.kind}: ${entry.detail ?? ''}`);
    }
  }
  // 台帳を手で空にしても再解析では再現するので突合する
  if (analysis.rejects.length !== manifest.rejects.length) {
    violations.push(`rejects 件数が再解析と不一致: manifest ${manifest.rejects.length} / 再解析 ${analysis.rejects.length}`);
  }
  if (analysis.reviewQueue.length !== manifest.reviewQueue.length) {
    violations.push(`reviewQueue 件数が再解析と不一致: manifest ${manifest.reviewQueue.length} / 再解析 ${analysis.reviewQueue.length}`);
  }
  return result(def, {
    status: verdict(violations, []),
    checked: 2,
    unit: `台帳（rejects ${manifest.rejects.length} 件 / reviewQueue ${manifest.reviewQueue.length} 件）`,
    violations,
  });
}

/**
 * 12. 同一章の重複 indexable なし（全文書横断）。
 * 同一原本を複数機関が公開しているため、canonical 以外まで索引対象になると
 * 検索結果で自サイト同士が競合する。編・章の組で二重登録を検出する。
 */
/** GFM の許容理由コード。標準以外の値が manifest に出たら生成器の変更を見落としている。 */
const TABLE_REASONS = new Set([
  'restored', 'restored-standards-list', 'restored-override', 'override-verbatim', 'too-few-rows', 'tab-character',
  'empty-layout', 'columns-out-of-range', 'lossy', 'ragged-rows', 'empty-cell', 'pipe-in-cell',
]);

/**
 * 表の扱いを検査する。
 *
 * ここで見たいのは 2 つ。**台帳が実体と合っているか**（GFM にしたと言っている数だけ本当に
 * GFM が出ているか）と、**GFM 化で文字が失われていないか**。後者は生成器の内部検査に任せず、
 * 出力された GFM のセルを連結したものが原典ページの本文に実在することを独立に確認する
 * （生成器と検査で同じ関数を使うと、その関数のバグは永久に見つからない）。
 */
/** 表の記法（| ・区切り行の - と :・<br>）と空白を除く。GFM で書いた文字起こしと章記事の表のセルを比べるため */
function stripTableSyntax(text) {
  return text
    .replace(/<br\s*\/?>/gi, '')
    .replace(/\|\s*:?-{3,}:?\s*(?=\|)/g, '')
    .replace(/[|\s　]/g, '');
}

function checkTables(def, { manifest, agencyId, documentId, document, overrides, analysis }) {
  const violations = [];
  const notes = [];
  let gfmFound = 0;
  let listFound = 0;
  let overrideFound = 0;
  let verbatimFound = 0;
  let verified = 0;
  const tableOverrides = loadTableOverrides(`${agencyId}/${documentId}`);

  /**
   * 組み直した表 1 件の照合。生成器の applyTableOverride とは別に書く（同じ関数で照合すると、その関数の
   * 誤りは永久に見つからない）。見るのは: 承認済み・layout のハッシュが key・layout が原典にある・
   * 部品の文字と版面（取り込んだ版面を含む）の文字が多重集合で一致（結合セルの繰り返し {same} は数えない）。
   */
  const verifyTableOverride = (key, absorbedInto, existsInSource, variant = null) => {
    const entry = variant ?? tableOverrides.get(key);
    if (!entry) return '組み直しのファイルが無い';
    if (entry.review?.status !== 'approved') return `承認されていない（${entry.review?.status ?? 'review なし'}）`;
    const hash = createHash('sha256').update((entry.layout ?? []).join('').replace(/[\s　]/g, ''), 'utf8').digest('hex').slice(0, 16);
    if (hash !== key) return `layout のハッシュ ${hash} が key と違う`;
    if (!existsInSource(entry.layout)) return 'layout が原典の出所ページに見つからない';
    if (absorbedInto) {
      const target = tableOverrides.get(absorbedInto);
      return target && (target.absorbs ?? []).includes(key) ? null : `取り込み先 ${absorbedInto} が absorbs に持っていない`;
    }
    if (entry.kind === 'verbatim') return null;
    const bag = (texts) => {
      const counts = new Map();
      for (const ch of texts.join('').replace(/[\s　]/g, '')) counts.set(ch, (counts.get(ch) ?? 0) + 1);
      return counts;
    };
    const strings = [];
    const collect = (value) => {
      if (typeof value === 'string') strings.push(value);
      else if (Array.isArray(value)) value.forEach(collect);
      else if (value && typeof value === 'object' && !('same' in value)) {
        for (const field of ['header', 'rows', 'items', 'text', 'lines', 'notes', 'parts']) if (field in value) collect(value[field]);
      }
    };
    collect({ header: entry.header, rows: entry.rows, items: entry.items, notes: entry.notes, parts: entry.parts });
    const { before = [], after = [] } = entry.absorbsParagraphs ?? {};
    const paragraphs = [...before, ...after];
    for (const [side, group] of [['before', before], ['after', after]]) {
      if (group.length && !existsInSource(group)) return `absorbsParagraphs.${side} の段落が原典の出所ページに見つからない`;
    }
    const expected = [...entry.layout, ...paragraphs];
    for (const absorbed of entry.absorbs ?? []) expected.push(...(tableOverrides.get(absorbed)?.layout ?? []));
    const want = bag(expected);
    const got = bag(strings);
    const keys = new Set([...want.keys(), ...got.keys()]);
    const diff = [...keys].filter((ch) => (want.get(ch) ?? 0) !== (got.get(ch) ?? 0));
    return diff.length ? `部品の文字が版面と合わない（${diff.slice(0, 8).map((ch) => `${ch} 版面${want.get(ch) ?? 0}/部品${got.get(ch) ?? 0}`).join('、')}）` : null;
  };

  // 原典ページの本文（空白除去）をページ単位で用意し、GFM セルの実在確認に使う。
  // pageBody は解析が柱・印刷ページ番号として除いた行を除いたもので、ページをまたぐ表の照合に使う
  // （柱の無い文書もあるので「最初と最後の行」と決め打ちしない）。
  const furniture = new Map();
  for (const entry of [...(analysis?.removed.runningHeaders ?? []), ...(analysis?.removed.printPageNumbers ?? [])]) {
    furniture.set(entry.page, [...(furniture.get(entry.page) ?? []), entry.text]);
  }
  const pageText = new Map();
  const pageBody = new Map();
  const pagePlain = new Map();
  for (const part of document.parts) {
    const source = toLf(readFileSync(join(LIBRARY_ROOT, part.file), 'utf8')).toString('utf8');
    const heads = [...source.matchAll(/^## PDF page (\d+)\s*$/gm)];
    heads.forEach((match, index) => {
      const start = (match.index ?? 0) + match[0].length;
      const end = heads[index + 1]?.index ?? source.length;
      const body = source.slice(start, end).match(/`{3,4}text\s*\r?\n([\s\S]*?)\r?\n`{3,4}/);
      if (!body) return;
      pageText.set(Number(match[1]), body[1].replace(/[\s　]/g, ''));
      // 画像から起こしたページは表を GFM で書いている。章記事の表のセルと比べるときは記法（| と区切り行・<br>）を除く（DN-0916）
      pagePlain.set(Number(match[1]), stripTableSyntax(body[1]));
      const content = body[1].split('\n').filter((line) => line.trim() !== '');
      const removedLines = [...(furniture.get(Number(match[1])) ?? [])];
      const kept = content.filter((line) => {
        const at = removedLines.indexOf(line.replace(/^[\s　]+|[\s　]+$/g, ''));
        if (at < 0) return true;
        removedLines.splice(at, 1);
        return false;
      });
      pageBody.set(Number(match[1]), kept.join('').replace(/[\s　]/g, ''));
    });
  }

  for (const chapter of manifest.chapters) {
    for (const [reason, count] of Object.entries(chapter.tableOutcomes ?? {})) {
      if (!TABLE_REASONS.has(reason)) {
        violations.push(`${chapter.chapterId}: 未知の表理由コード ${reason}（${count} 件）`);
      }
    }
    const declared = (chapter.stats.tablesGfm ?? 0) + (chapter.stats.tablesList ?? 0) + (chapter.stats.tablesOverride ?? 0) + (chapter.stats.tablesVerbatim ?? 0);
    if (declared !== chapter.stats.tables) {
      violations.push(
        `${chapter.chapterId}: 表 ${chapter.stats.tables} 件に対し内訳が ${declared} 件（GFM ${chapter.stats.tablesGfm} + 一覧 ${chapter.stats.tablesList ?? 0} + 組み直し ${chapter.stats.tablesOverride ?? 0} + 版面 ${chapter.stats.tablesVerbatim}）`,
      );
    }

    const { text: raw } = readChapterFile(agencyId, documentId, chapter.file);
    if (raw === null) {
      violations.push(`${chapter.chapterId}: 章ファイルが無く表を検査できない`);
      continue;
    }
    // 差し込んだ地方の訂正・追加（目印で囲んだ範囲）は原典の表ではないので数えない（照合は check-standards-amendments）
    const text = stripAmendmentBlocks(raw);
    const lines = text.split('\n');
    // 復元した文字列が原典のどこかのページに実在するか（章の出所ページ内で探す）。
    // ページをまたぐ表・一覧は、柱と印刷ページ番号を除いて出所ページをつないだ本文でも探す。
    const existsInSource = (pieces) => {
      const joined = pieces.join('').replace(/[\s　]/g, '').replace(/\\([\\`*_[\]<>{}|.#>+-])/g, '$1');
      return chapter.sourcePages.some((page) => (pageText.get(page) ?? '').includes(joined))
        || chapter.sourcePages.map((page) => pageBody.get(page) ?? '').join('').includes(joined);
    };
    // GFM の表のセル: 文字起こしの GFM（画像から起こしたページ）とも比べられるよう、両方から表の記法を除いて探す
    const existsInSourceAsTable = (pieces) =>
      existsInSource(pieces.map((piece) => piece.replace(/<br\s*\/?>/gi, '')))
      || chapter.sourcePages.some((page) => (pagePlain.get(page) ?? '').includes(stripTableSyntax(pieces.join('').replace(/\\([\\`*_[\]<>{}|.#>+-])/g, '$1'))))
      // 章記事のセルは長音の化けを直して出すので、直した後の原典とも比べる（DN-1564）
      || chapter.sourcePages.some((page) => repairLibraryChouon(pagePlain.get(page) ?? '').includes(stripTableSyntax(pieces.join('').replace(/\\([\\`*_[\]<>{}|.#>+-])/g, '$1'))));
    let inCode = false;
    for (let i = 0; i < lines.length; i += 1) {
      // 版面のまま残った表は ```text。XML の記載例（```xml・DN-1516）は表ではないので数えない
      if (/^```/.test(lines[i])) { if (!inCode && /^```text\s*$/.test(lines[i])) verbatimFound += 1; inCode = !inCode; continue; }
      if (inCode) continue;
      // 原本と照合して組み直した表（生成器が `{/* table-override: KEY */}` を前に置く）
      const marker = lines[i].match(/^\{\/\* table-override: ([0-9a-f]{16})(?: absorbed-into ([0-9a-f]{16}))? \*\/\}$/);
      if (marker) {
        // 段落で選ぶ差し替え（paragraphVariants）は、どれが使われても良いよう候補ごとに照合する（DN-1052）
        const problem = verifyTableOverride(marker[1], marker[2] ?? null, existsInSource)
          ?? (marker[2] ? null : variantsOf(tableOverrides.get(marker[1]) ?? {}).map((v, n) => {
            const p = verifyTableOverride(marker[1], null, existsInSource, v);
            return p ? `paragraphVariants[${n}]: ${p}` : null;
          }).find(Boolean) ?? null);
        if (problem) violations.push(`${chapter.chapterId}: 組み直した表 ${marker[1]}: ${problem}`);
        else verified += 1;
        const entry = tableOverrides.get(marker[1]);
        if (marker[2]) { overrideFound += 1; continue; }
        if (entry?.kind === 'verbatim') continue; // 版面のまま残すと判断した表。次のコードブロックは版面保持として数える
        overrideFound += 1;
        let end = i + 1;
        while (end < lines.length && !/^<SourceRef [^>]*kind="table"/.test(lines[end])) end += 1;
        i = end;
        continue;
      }
      // 基準類の一覧（`- ` の箇条書き）。章記事で行頭が `- ` になるのは生成器の一覧だけ
      // （散文の行頭の `-` は escapeBlockStart が `\-` にする）
      if (/^- /.test(lines[i])) {
        listFound += 1;
        let end = i;
        while (end < lines.length && /^- /.test(lines[end])) end += 1;
        if (existsInSource(lines.slice(i, end).map((line) => line.slice(2)))) verified += 1;
        else violations.push(`${chapter.chapterId}: 基準類の一覧の内容が原典 p.${chapter.firstPage}-${chapter.lastPage} に見つからない（組み直しで文字が変わった疑い）`);
        i = end - 1;
        continue;
      }
      if (!/^\|.*\|$/.test(lines[i]) || !/^\|( *:?-{3,}:? *\|)+$/.test(lines[i + 1] ?? '')) continue;
      gfmFound += 1;
      let end = i + 2;
      const cells = [];
      for (const row of [lines[i], ...lines.slice(i + 2)]) {
        if (!/^\|/.test(row)) break;
        cells.push(row.replace(/^\||\|$/g, '').split('|').join(''));
      }
      while (end < lines.length && /^\|/.test(lines[end])) end += 1;
      if (!existsInSourceAsTable(cells)) {
        violations.push(`${chapter.chapterId}: GFM 表のセル内容が原典 p.${chapter.firstPage}-${chapter.lastPage} に見つからない（GFM 化で文字が変わった疑い）`);
      } else {
        verified += 1;
      }
      i = end - 1;
    }
  }

  const declaredGfm = manifest.audit.tablesGfm ?? 0;
  const declaredList = manifest.audit.tablesList ?? 0;
  const declaredOverride = manifest.audit.tablesOverride ?? 0;
  const declaredVerbatim = manifest.audit.tablesVerbatim ?? 0;
  if (gfmFound !== declaredGfm) {
    violations.push(`GFM 表の実数 ${gfmFound} 件 ≠ 台帳 ${declaredGfm} 件`);
  }
  if (overrideFound !== declaredOverride) {
    violations.push(`組み直した表の実数 ${overrideFound} 件 ≠ 台帳 ${declaredOverride} 件`);
  }
  if (listFound !== declaredList) {
    violations.push(`基準類の一覧の実数 ${listFound} 件 ≠ 台帳 ${declaredList} 件`);
  }
  if (verbatimFound !== declaredVerbatim) {
    violations.push(`コードブロックの実数 ${verbatimFound} 件 ≠ 台帳 ${declaredVerbatim} 件`);
  }
  const total = gfmFound + listFound + overrideFound + verbatimFound;
  // 表を持たない文書（要綱の解説など）は設定 noTables に理由つきで宣言する。宣言と実数 0 の一致を検査とし、
  // 宣言があるのに表が出たら古い宣言として止める（宣言の無い 0 件は従来どおり検査不成立）
  const noTables = overrides?.documents?.[`${agencyId}/${documentId}`]?.noTables;
  if (noTables && total > 0) violations.push(`設定 noTables（表を持たない）と宣言しているのに表が ${total} 件ある`);
  if (noTables && total === 0) {
    return result(def, { status: verdict(violations, []), checked: manifest.chapters.length, unit: `章（表 0 件・設定 noTables: ${noTables}）`, violations });
  }
  if (total === 0) {
    return result(def, { status: INCONCLUSIVE, checked: 0, unit: '表', violations: ['表が 1 件も無い。検査が成立しない'] });
  }
  notes.push(
    `GFM ${gfmFound} 件・基準類の一覧 ${listFound} 件・原本照合の組み直し ${overrideFound} 件（うち原典との一致確認 ${verified} 件） / 版面保持 ${verbatimFound} 件・理由内訳 ${Object.entries(manifest.tableOutcomes ?? {}).filter(([r]) => !r.startsWith('restored')).map(([r, c]) => `${r} ${c}`).join(' / ') || 'なし'}`,
  );
  // 版面保持（コードブロック）の表は読めないので、文書ごとの基準を超えたら止める（増やさない・組み直したら下げる。DN-0850）
  const verbatimLimit = overrides?.readabilityBaselines?.[`${agencyId}/${documentId}`]?.verbatimTables;
  if (verbatimLimit === undefined) violations.push(`設定 readabilityBaselines に ${agencyId}/${documentId} の verbatimTables（版面のまま残った表の基準）が無い（件数 ${verbatimFound}）`);
  else if (verbatimFound > verbatimLimit) violations.push(`版面のまま残った表が ${verbatimFound - verbatimLimit} 件増えた（${verbatimFound} > 基準 ${verbatimLimit}）。原本と照合して組み直す（/standards-table-rebuild）`);
  else if (verbatimFound < verbatimLimit) notes.push(`版面のまま残った表の基準を ${verbatimFound} に下げられる（${datasetPath('config.standards-structure')} の readabilityBaselines.verbatimTables）`);
  return result(def, { status: verdict(violations, []), checked: total, unit: '表', violations, notes });
}

/**
 * 章ごとの OGP 画像の被覆。
 *
 * 章記事は MDX ではないので check-ogp-coverage（published な MDX を数える）の射程外にあり、
 * 放っておくと「章の OGP が 1 枚も無くても全部緑」になる。ここで章数と画像枚数を突き合わせる。
 *
 * 画像の実体はローカルに無いことがある（R2 へ退避されるため）。ローカル実体と退避台帳の
 * どちらかにあれば OK とし、両方に無いものだけを違反にする（asset-storage の他の検査と同じ考え方）。
 */
function checkChapterOgp(def, { manifest, agencyId, documentId, assetManifest }) {
  const violations = [];
  const notes = [];
  let local = 0;
  let offloaded = 0;

  for (const chapter of manifest.chapters) {
    const relPath = `content/site/standards-articles/${agencyId}/${documentId}/chapters/${chapter.chapterId}/ogp.png`;
    const onDisk = existsSync(join(process.cwd(), relPath)); // root-ok: テストが一時ディレクトリを cwd にして実行する
    const inLedger = Boolean(assetManifest?.entries?.[relPath]);
    if (onDisk) local += 1;
    else if (inLedger) offloaded += 1;
    else violations.push(`${chapter.chapterId}: OGP 画像がローカルにも退避台帳にも無い（${relPath}）`);
  }

  if (manifest.chapters.length === 0) {
    return result(def, { status: INCONCLUSIVE, checked: 0, unit: '章', violations: ['章が 0 件'] });
  }
  // 台帳に 1 件も載っていない状態は、未供給と「参照の壊れ」の区別がつかない。
  // ローカル実体で緑になっている裏で参照が死んでいても気づけるよう、台帳側の件数も必ず出す。
  const ledgerHits = manifest.chapters.filter(
    (c) => assetManifest?.entries?.[
      `content/site/standards-articles/${agencyId}/${documentId}/chapters/${c.chapterId}/ogp.png`
    ],
  ).length;
  notes.push(
    `ローカル実体 ${local} 件 / 退避台帳のみ ${offloaded} 件 / 台帳に載っている ${ledgerHits} 件（生成: npm run build-standards-ogp）`,
  );
  return result(def, {
    status: verdict(violations, []),
    checked: manifest.chapters.length,
    unit: '章',
    violations,
    notes,
  });
}

function checkDuplicateIndexable(def, documents) {
  const violations = [];
  const notes = [];
  const keys = new Map();
  let chapters = 0;
  let indexable = 0;

  for (const doc of documents) {
    for (const chapter of doc.manifest.chapters) {
      chapters += 1;
      if (!chapter.indexable) continue;
      indexable += 1;
      // 同じ原本を複数機関が出しているのは共通仕様書（role=common）だけ。特記仕様書・地方独自の章は
      // 章番号が共通仕様書と同じでも別の文書なので、文書の中でだけ重複を見る
      const family = doc.manifest.documentRole === 'common' ? 'common' : doc.target;
      const key = `${family}:${chapter.bookNumber}-${chapter.chapterNumber}`;
      keys.set(key, [...(keys.get(key) ?? []), `${doc.target}:${chapter.chapterId}`]);
    }
  }
  for (const [key, owners] of keys) {
    const [book, chapterNo] = key.split(':')[1].split('-');
    if (owners.length > 1) violations.push(`第${book}編第${chapterNo}章 が ${owners.length} 箇所で indexable: ${owners.join(', ')}`);
  }
  if (chapters === 0) {
    return result(def, { status: INCONCLUSIVE, checked: 0, unit: '章', violations: ['章が 0 件。重複検査が成立しない'] });
  }
  if (indexable === 0) {
    // 対象文書が非 canonical だけのときは重複が起こりえない。緑の意味を誤読させないため明示する。
    notes.push(
      `indexable:true の章が 0 件（${documents.map((d) => `${d.target}=${d.manifest.indexableReason}`).join(' / ')}）。重複判定の対象が無い状態`,
    );
  }
  return result(def, {
    status: verdict(violations, []),
    checked: chapters,
    unit: `章（うち indexable ${indexable} 件）`,
    violations,
    notes,
  });
}

/**
 * catalog の全文書が「生成対象」か「理由つきの除外」のどちらかに入っているかを検査する。
 *
 * 生成対象を 1 件減らしても他の検査は緑のままなので、被覆を見ないと「対象から外して緑」が
 * 通ってしまう。さらに除外理由は**主張したままにせず実データで裏を取る**:
 *   duplicate-source        … 本当に他文書と原本 SHA-256 が一致するか
 *   no-book-chapter-structure … 本当に編・章の柱を持たないか（柱の出現率 < 90%）
 * これをやらないと `documents: "*"` が「何でも除外してよい」抜け道になる。
 */
function checkCatalogCoverage(def, catalog, overrides) {
  const violations = [];
  const notes = [];
  const built = new Set(overrides.build?.documents ?? []);
  const reasons = overrides.skipped?.reasons ?? {};
  const explicitSkips = new Map();
  let wildcardReason = null;

  for (const [key, entry] of Object.entries(reasons)) {
    if (entry.documents === '*') { wildcardReason = key; continue; }
    for (const target of entry.documents ?? []) explicitSkips.set(target, key);
  }

  const shaOwners = new Map();
  for (const doc of catalog.documents) {
    shaOwners.set(doc.sourceSha256, [...(shaOwners.get(doc.sourceSha256) ?? []), `${doc.agencyId}/${doc.documentId}`]);
  }

  let covered = 0;
  const tally = { built: 0, wildcard: 0 };
  for (const doc of catalog.documents) {
    const target = `${doc.agencyId}/${doc.documentId}`;
    if (built.has(target)) { covered += 1; tally.built += 1; continue; }

    const reason = explicitSkips.get(target) ?? wildcardReason;
    if (!reason) {
      violations.push(`${target} が build.documents にも skipped にも無い（黙って対象外にしている）`);
      continue;
    }
    covered += 1;
    tally[reason] = (tally[reason] ?? 0) + 1;
    if (reason === wildcardReason && !explicitSkips.has(target)) tally.wildcard += 1;

    // 主張した除外理由が実データで成り立つか
    if (reason === 'duplicate-source') {
      const owners = (shaOwners.get(doc.sourceSha256) ?? []).filter((o) => o !== target);
      if (owners.length === 0) {
        violations.push(`${target} を duplicate-source として除外しているが、原本 SHA-256 が一致する他文書が無い`);
      }
    } else if (reason === 'no-book-chapter-structure') {
      let ratio = null;
      try {
        const pages = loadDocumentPages(doc);
        const withHeader = pages.filter((page) => {
          const first = page.lines.find((line) => line.trim());
          return first ? patterns.RE_RUNNING_HEADER.test(first) : false;
        }).length;
        ratio = withHeader / pages.length;
      } catch (error) {
        violations.push(`${target} の除外理由を検証できない（原典を読めない: ${error.message}）`);
        continue;
      }
      if (ratio >= 0.9) {
        violations.push(
          `${target} を「編・章の柱を持たない」として除外しているが、実際は ${(ratio * 100).toFixed(1)}% のページが柱を持つ（構造化できるはず）`,
        );
      }
    }
  }

  if (catalog.documents.length === 0) {
    return result(def, { status: INCONCLUSIVE, checked: 0, unit: '文書', violations: ['catalog の文書が 0 件'] });
  }
  notes.push(
    `内訳: 生成 ${tally.built} / ${Object.entries(tally)
      .filter(([k]) => k !== 'built' && k !== 'wildcard')
      .map(([k, v]) => `${k} ${v}`)
      .join(' / ')}（うち除外理由の実データ検証 ${covered - tally.built} 件）`,
  );
  return result(def, {
    status: verdict(violations, []),
    checked: catalog.documents.length,
    unit: '文書（catalog 全件）',
    violations,
    notes,
  });
}

/**
 * 16. 節ページの切り出しが台帳と一致。
 * 長い章は章ページが節の一覧になり、本文は節ページにしか出ない。切り出しで行が落ちる・
 * 節の並びが manifest と食い違う・最初の節より前に本文が残る（どのページにも出ない）と、
 * 章ページの検査が全部緑でも読者には本文が欠ける。切り出しはサイトと同じ関数で行う。
 * あわせて splitBySection の立ち方が設定の基準（sectionPages.minOutputBytes）と合っているかを見る。
 */
function checkSectionPages(def, { manifest, agencyId, documentId, overrides }) {
  const violations = [];
  const threshold = overrides.sectionPages?.minOutputBytes ?? Infinity;
  let checked = 0;
  let splitChapters = 0;
  let sectionPages = 0;
  for (const chapter of manifest.chapters) {
    checked += 1;
    const expected = chapter.sections.length >= 2 && chapter.outputBytes >= threshold;
    if (Boolean(chapter.splitBySection) !== expected) {
      violations.push(`${chapter.chapterId}: splitBySection=${Boolean(chapter.splitBySection)} だが基準では ${expected}（build-standard-articles.mjs を回し直す）`);
    }
    if (!chapter.splitBySection) continue;
    splitChapters += 1;
    const { path, text } = readChapterFile(agencyId, documentId, chapter.file);
    if (text === null) {
      violations.push(`${chapter.file}: ファイルが無い（${path}）`);
      continue;
    }
    const split = splitChapterBySection(text);
    const rejoined = [...split.preamble, ...split.sections.flatMap((section) => section.lines)].join('\n');
    if (rejoined !== text) violations.push(`${chapter.file}: 節への切り出しで行が変わる（復元が元と一致しない）`);
    // 最初の節より前は章ページが節の一覧の上に出す。そこに置いてよいのは生成器が入れる地方の訂正・
    // 追加の案内（manifest の amendments）だけで、原本の本文が残っていたら節の切り出しの誤り
    const leftover = chapterPreambleText(text);
    if (leftover && !chapter.amendments) violations.push(`${chapter.file}: 最初の節より前に本文がある（節ページに出ない）: ${leftover.slice(0, 60)}`);
    const found = split.sections.map((section) => section.number).join(',');
    const recorded = chapter.sections.map((section) => section.number).join(',');
    if (found !== recorded) violations.push(`${chapter.file}: 節の並びが manifest と違う（本文 ${found} / manifest ${recorded}）`);
    for (const section of split.sections) {
      sectionPages += 1;
      if (!sectionPageMarkdown(section.lines).trim()) violations.push(`${chapter.file}: 第${section.number}節の本文が空`);
    }
  }
  if (checked === 0) {
    return result(def, { status: INCONCLUSIVE, checked: 0, unit: '章', violations: ['章が 0 件。節ページの照合が成立しない'] });
  }
  return result(def, {
    status: verdict(violations, []),
    checked,
    unit: '章',
    violations,
    notes: [`節ページに分けた章 ${splitChapters} 件・節ページ ${sectionPages} 件（基準 ${threshold === Infinity ? '未設定' : `${threshold} バイト以上`}）`],
  });
}

/**
 * 17〜19. 読める形になっているか（見た目の崩れを生成物の Markdown から数える）。
 *
 * 2026-10-16、文の途中で段落が切れる（ぶら下げ字下げ・ページの変わり目）・表の見出しが段落に化ける・
 * 長い文のセルが押しつぶされる、を利用者が画面で見つけた。文字の取りこぼし・ハッシュ・件数の検査は
 * すべて合格していた（中身が正しくても読めない形は捕まえていなかった）。ここでは生成器とは別の実装で、
 *   17: 句点で終わらない段落の次に、文頭に来ない字（ひらがな・読点・閉じ括弧）で始まる段落が続く箇所と、
 *       読点で終わる段落の次に語（漢字・かな）で始まる段落が続く箇所（ページの変わり目の分断。DN-0864）
 *   18: 表（とその SourceRef）の前後にある、句点の無い短い段落（見出し・行が表から外れた疑い）
 *   19: 見出しも中身も空の表・全行が空の列を持つ表
 * を数える。17・18 は原本の書き方で正しく分かれる箇所（「東北地方──30㎝」の一覧・表の上の小見出し）も
 * 含むので、設定 readabilityBaselines の件数を超えたら失敗にする（増やさない）。19 は 0 件を要求する。
 */
function checkReadability([midDef, strayDef, brokenDef], { manifest, agencyId, documentId, overrides }) {
  const baseline = overrides.readabilityBaselines?.[`${agencyId}/${documentId}`] ?? {};
  const kindOf = (block) => {
    if (block === undefined) return 'none';
    if (block.startsWith('|')) return 'table';
    if (block.startsWith('```')) return 'code';
    if (block.startsWith('#')) return 'heading';
    if (block.startsWith('<') || block.startsWith('{/*')) return 'meta';
    if (block.startsWith('- ')) return 'list';
    if (block.startsWith('**')) return 'caption';
    return 'para';
  };
  const notStart = /^[ぁ-ゖ、。ー）」』】〕］]/;
  const sentenceEnd = /[。）」』：]$/;
  const wordStart = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]/u;
  const mid = [];
  const stray = [];
  const broken = [];
  let chaptersChecked = 0;
  for (const chapter of manifest.chapters) {
    const { text: raw } = readChapterFile(agencyId, documentId, chapter.file);
    if (raw === null) continue;
    const text = stripAmendmentBlocks(raw);
    chaptersChecked += 1;
    const blocks = text.split(/\n\n+/);
    // 版面保持のコードブロックは中に空行を持つ。その中の塊は 17・18 の段落とも 19 の表とも数えない
    let fenceOpen = false;
    blocks.forEach((block, i) => {
      const insideCode = fenceOpen;
      if (((block.match(/^```/gm) ?? []).length) % 2 === 1) fenceOpen = !fenceOpen;
      const kind = kindOf(block);
      const body = block.replace(/^> /, '').trim();
      // コードブロック（版面保持）の中の塊は段落ではない（17・18 も数えない）
      if (kind === 'para' && !insideCode) {
        let p = i - 1;
        while (p >= 0 && kindOf(blocks[p]) === 'meta') p -= 1;
        const prev = (blocks[p] ?? '').replace(/^> /, '').trim();
        // 式の後の「ここで、Ｆ：推定強度」は変数の説明の始まり（文の途中ではない。DN-0864）
        const formulaLegend = /^ここで[、，]/.test(body) && !/[、，]$/.test(prev);
        // 読点で終わる段落の次に語で始まる段落が続くのも文の途中（ページの変わり目の「…確認するため、」⏎「破砕混合の際に…」。DN-0864）
        const afterComma = /[、，]$/.test(prev) && wordStart.test(body);
        if (kindOf(blocks[p]) === 'para' && !sentenceEnd.test(prev) && ((notStart.test(body) && !formulaLegend) || afterComma)) {
          mid.push(`${chapter.chapterId}: …${prev.slice(-12)} ⏎ ${body.slice(0, 16)}`);
        }
        const nearTable = [blocks[i - 2], blocks[i - 1], blocks[i + 1], blocks[i + 2]].some(
          (x) => x !== undefined && (kindOf(x) === 'table' || /kind="table"/.test(x)),
        );
        if (body.length <= 25 && !body.includes('。') && nearTable) stray.push(`${chapter.chapterId}: ${body}`);
      }
      if (kind === 'table' && !insideCode) {
        const rows = block
          .split('\n')
          .filter((line) => line.startsWith('|') && !/^\|( *:?-{3,}:? *\|)+$/.test(line))
          .map((line) => line.replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim()));
        const header = rows[0] ?? [];
        // 様式の記入欄は原本でも空欄なので、空の列に数えない（DN-0916）。見出しが「記入欄」など、
        // または 2 列の「項目名 | 空欄」の様式（全行の 1 列目に項目名がある）
        const labelForm = header.length === 2 && rows.length > 1 && rows.slice(1).every((row) => row[0]);
        const isFormField = (cell, c) => /記入|欄$/.test(cell ?? '') || (labelForm && c === 1);
        const emptyColumns = header.filter((cell, c) => !isFormField(cell, c) && rows.every((row) => !row[c])).length;
        if (emptyColumns > 0 || (rows.length <= 1 && header.every((cell) => !cell))) {
          broken.push(`${chapter.chapterId}: 列 ${header.length}・全行が空の列 ${emptyColumns}・本体 ${rows.length - 1} 行`);
        }
      }
    });
  }
  if (chaptersChecked === 0) {
    return [midDef, strayDef, brokenDef].map((def) => result(def, { status: INCONCLUSIVE, checked: 0, unit: '章', violations: ['章ファイルが 0 件'] }));
  }
  const ratchet = (def, found, limit, label) => {
    const violations = [];
    const notes = [`${label} ${found.length} 件（基準 ${limit ?? '未設定'}）`];
    if (limit === undefined) violations.push(`設定 readabilityBaselines に ${agencyId}/${documentId} の基準が無い（件数 ${found.length}）`);
    else if (found.length > limit) violations.push(`${found.length - limit} 件増えた（${found.length} > 基準 ${limit}）`, ...found.slice(0, 12).map((s) => `  ${s}`));
    else if (found.length < limit) notes.push(`基準を ${found.length} に下げられる（${datasetPath('config.standards-structure')} の readabilityBaselines）`);
    return result(def, { status: verdict(violations, []), checked: chaptersChecked, unit: '章', violations, notes });
  };
  return [
    ratchet(midDef, mid, baseline.midSentenceBreaks, '文の途中の改行の候補'),
    ratchet(strayDef, stray, baseline.strayTableFragments, '表の前後の短い段落'),
    result(brokenDef, { status: verdict(broken, []), checked: chaptersChecked, unit: '章', violations: broken }),
  ];
}

/** 正規MDと元JSONから再投影し、保存された表示・全文の欠落を検知する。 */
function checkGroupedTables(def, { manifest, agencyId, documentId, document }) {
  const violations = [];
  let checked = 0;
  let cells = 0;
  let fallbacks = 0;
  const lookup = loadTableOverrides(`${agencyId}/${documentId}`);
  const root = join(ARTICLES_ROOT, agencyId, documentId);
  for (const chapter of manifest.chapters) {
    const markdown = readFileSync(join(root, chapter.file), 'utf8').replace(/\r\n/gu, '\n');
    const records = [...markdown.matchAll(/\{\/\* table-override: ([a-f0-9]{16}) \*\/\}/gu)].map((match) => ({
      key: match[1], prepared: prepareGroupedTable(lookup.get(match[1]), (key) => lookup.get(key)),
    }));
    if (!records.length) continue;
    checked += records.length;
    const expected = projectGroupedChapter(markdown, records, { sourceUrl: document.sourceUrl, figuresOf: tableFiguresOf(`${agencyId}/${documentId}`, chapter.chapterId) });
    cells += expected.tables.reduce((sum, t) => sum + t.coverage.length, 0);
    fallbacks += expected.tables.filter((t) => !t.ok).length;
    violations.push(...groupedCoverageErrors(expected));
    if (!chapter.presentationFile || !existsSync(join(root, chapter.presentationFile))) {
      violations.push(`${chapter.chapterId}: 表示ファイルが無い`);
      continue;
    }
    const actual = JSON.parse(readFileSync(join(root, chapter.presentationFile), 'utf8'));
    if (JSON.stringify(actual) !== JSON.stringify(groupedArtifact(expected))) violations.push(`${chapter.chapterId}: 表示・全文が元セルからの再生成と不一致`);
  }
  return result(def, { status: checked ? verdict(violations, []) : INCONCLUSIVE, checked, unit: `表（解決済み ${cells} セル、フォールバック ${fallbacks} 件）`, violations });
}

// ---- 文書単位の実行 -------------------------------------------------------

function inspectDocument(target, catalog, overrides) {
  const [agencyId, documentId] = target.split('/');
  const document = catalog.documents.find((d) => d.agencyId === agencyId && d.documentId === documentId);
  if (!document) throw new Error(`catalog.json に ${target} が無い`);
  const { path: manifestPath, raw: manifestRaw, manifest } = readManifest(agencyId, documentId);
  const analysis = analyzeDocument(document, overrides);
  return { target, agencyId, documentId, document, manifest, manifestRaw, manifestPath, analysis, overrides };
}

function runDocumentChecks(context) {
  return [
    checkLineAccounting(CHECK_DEFS[0], context),
    checkPageCoverage(CHECK_DEFS[1], context),
    checkRemovalAudit(CHECK_DEFS[2], context),
    checkNumbering(CHECK_DEFS[3], context),
    checkHeadingLevels(CHECK_DEFS[4], context),
    checkReplacementChars(CHECK_DEFS[5], context),
    checkSourceRefs(CHECK_DEFS[6], context),
    checkSourcePages(CHECK_DEFS[7], context),
    checkSourceHashes(CHECK_DEFS[8], context),
    checkOutputHashes(CHECK_DEFS[9], context),
    checkRejects(CHECK_DEFS[10], context),
  ];
}

/** 入力を読めなかった文書は 12 件すべてを「検査不成立」として並べる（緑にも赤にもしない）。 */
function inconclusiveChecks(reason) {
  return CHECK_DEFS.map((def) => result(def, { status: INCONCLUSIVE, checked: 0, unit: '-', violations: [reason] }));
}

// ---- 出力 -----------------------------------------------------------------

function renderText(report) {
  const lines = [];
  for (const doc of report.documents) {
    lines.push('');
    lines.push(`=== ${doc.target}${doc.title ? `（${doc.title}）` : ''} ===`);
    for (const check of doc.checks) {
      const label = check.status === INCONCLUSIVE ? '検査不成立' : check.status;
      const count = check.checked === 0 && check.status === INCONCLUSIVE ? '検査 0 件' : `検査 ${check.checked} ${check.unit}`;
      lines.push(`[${check.id}/${CHECK_DEFS.length}] ${check.name} ... ${label} (${count})`);
      for (const violation of check.violations) lines.push(`    - ${violation}`);
      for (const note of check.notes) lines.push(`    (注) ${note}`);
    }
  }
  const t = report.totals;
  lines.push('');
  lines.push(`合計: 対象文書 ${report.documents.length} 件 / PASS ${t.pass} ・ WARN ${t.warn} ・ FAIL ${t.fail} ・ 検査不成立 ${t.inconclusive}`);
  if (report.figures) lines.push(`図（検査 20）: 画像があるべき図の SourceRef ${report.figures.refs} 件を実検査 / 画像が入った図 ${report.figures.images} 件`);
  if (report.error) lines.push(report.error);
  lines.push(
    report.exitCode === 0
      ? '判定: 全検査 PASS'
      : report.exitCode === 1
        ? '判定: 違反あり（FAIL）'
        : '判定: 検査不成立（1 件も検査できていない項目がある）',
  );
  return lines.join('\n');
}

// ---- 本体 -----------------------------------------------------------------

function main() {
  const args = process.argv.slice(2);
  const asJson = args.includes('--json');
  const explicit = args.filter((a) => !a.startsWith('--'));

  const report = { ok: false, documents: [], totals: { pass: 0, warn: 0, fail: 0, inconclusive: 0 }, exitCode: 2 };

  let overrides;
  let catalog;
  let targets = [];
  try {
    overrides = loadOverrides();
    catalog = getCatalog();
    targets = explicit.length > 0 ? explicit : (overrides.build?.documents ?? []);
  } catch (error) {
    report.error = `設定・catalog を読めない: ${error.message}`;
    report.documents = [];
    emit(report, asJson, report.error);
    return;
  }

  if (targets.length === 0) {
    report.error = `検査対象が 0 件（${datasetPath('config.standards-structure')} の build.documents を確認する）。検査不成立。`;
    emit(report, asJson, report.error);
    return;
  }

  // 退避台帳（R2 へ出した OGP の記録）。手書きで JSON を解析するとキー形状がズレても
  // ローカルに実体がある環境では気づけない（実際にそれで CI だけ赤にした）。
  // 退避システムと同じ loadManifest を使い、形状の真実源を 1 つにする。
  let assetManifest = null;
  try {
    assetManifest = loadAssetManifest();
  } catch {
    assetManifest = null;
  }

  const contexts = [];
  for (const target of targets) {
    try {
      contexts.push(inspectDocument(target, catalog, overrides));
    } catch (error) {
      report.documents.push({ target, title: null, checks: inconclusiveChecks(`検査不成立: ${error.message}`) });
    }
  }

  const crossCheck = contexts.length > 0
    ? checkDuplicateIndexable(CHECK_DEFS[11], contexts)
    : result(CHECK_DEFS[11], { status: INCONCLUSIVE, checked: 0, unit: '章', violations: ['検査できた文書が 0 件'] });
  // 被覆検査は「対象を明示指定して 1 文書だけ回した」ときに赤くしても意味が無いので、
  // 既定（build.documents 全量）で走ったときだけ判定する。
  const coverageCheck = explicit.length > 0
    ? result(CHECK_DEFS[12], {
        status: INCONCLUSIVE,
        checked: 0,
        unit: '文書',
        violations: ['対象を明示指定した実行では被覆を判定しない（引数なしで実行する）'],
      })
    : checkCatalogCoverage(CHECK_DEFS[12], catalog, overrides);

  for (const context of contexts) {
    report.documents.push({
      target: context.target,
      title: context.manifest.documentTitle,
      checks: [
        ...runDocumentChecks(context),
        crossCheck,
        coverageCheck,
        checkTables(CHECK_DEFS[13], context),
        checkChapterOgp(CHECK_DEFS[14], { ...context, assetManifest }),
        checkSectionPages(CHECK_DEFS[15], { ...context, overrides }),
        ...checkReadability([CHECK_DEFS[16], CHECK_DEFS[17], CHECK_DEFS[18]], { ...context, overrides }),
        checkFigures(CHECK_DEFS[19], context),
        ...(overrides.documents?.[context.target]?.tableLayout === 'grouped' ? [checkGroupedTables(CHECK_DEFS[20], context)] : []),
      ],
    });
  }

  for (const doc of report.documents) {
    for (const check of doc.checks) {
      if (check.status === PASS) report.totals.pass += 1;
      else if (check.status === WARN) report.totals.warn += 1;
      else if (check.status === FAIL) report.totals.fail += 1;
      else report.totals.inconclusive += 1;
    }
  }

  // 検査 20 の全文書の合計。既定（build.documents 全量）で図の SourceRef が 0 件なら図を 1 件も検査できていない
  const figureChecks = report.documents.flatMap((doc) => doc.checks.filter((check) => check.id === 20 && check.unit.startsWith('図の')));
  report.figures = {
    refs: figureChecks.reduce((sum, check) => sum + check.checked, 0),
    images: figureChecks.reduce((sum, check) => sum + Number(check.unit.match(/画像あり (\d+)/)?.[1] ?? 0), 0),
  };
  if (explicit.length === 0 && contexts.length > 0 && report.figures.refs === 0) {
    report.totals.inconclusive += 1;
    report.error = '図の SourceRef が全文書で 0 件。図の画像を 1 件も検査できていない（検査不成立）';
  }

  report.exitCode = report.totals.inconclusive > 0 ? 2 : report.totals.fail > 0 ? 1 : 0;
  report.ok = report.exitCode === 0;
  emit(report, asJson);
}

/** console.log の直後に process.exit を書くと出力がパイプで切れるので exitCode だけ設定する。 */
function emit(report, asJson, fallbackMessage) {
  if (asJson) {
    console.log(JSON.stringify(report, null, 2));
  } else if (report.documents.length === 0 && fallbackMessage) {
    console.error(fallbackMessage);
  } else {
    console.log(renderText(report));
  }
  process.exitCode = report.exitCode;
}

if (isCliEntry(import.meta.url)) main();

export { CHECK_DEFS, parseHeadings };
