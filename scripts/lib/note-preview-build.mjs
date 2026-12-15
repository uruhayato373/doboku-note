/**
 * note-preview-build.mjs — 有料 note 教材の「無料見本」を全文から作る・見本に有料側が混ざっていないか調べる（純関数のみ）。
 *
 * 全文は Git の外（非公開保管）、Git に置くのは見本（previewOnly・publicationHold・本文 sha256 を previewHashes に登録）だけ。
 * 見本の取り違え・有料本文や付録の混入・再編集のずれを tests/note-preview-roundtrip.test.mjs が通しで確かめる（DN-1452）。
 * 本文はメッセージに出さない（例外・戻り値とも件数と種類だけ）。判定は既存の部品を使う: previewIssue（note-preview-guard）・
 * boundaryHeadingRe / frontmatterValue / resolvePaidBoundary（note-paid-boundary）。
 */
import { createHash } from 'node:crypto';
import matter from 'gray-matter';
import { PUBLISHED_KEYS, previewBodyHash } from './note-preview-guard.mjs';
import { boundaryHeadingRe, frontmatterValue, resolvePaidBoundary } from './note-paid-boundary.mjs';

/** 有料側の行として照合する、正規化後の最短の長さ（短い行は一般的な語句と衝突する）。 */
export const MIN_PAID_LINE_LENGTH = 12;

const HEADING_RE = /^##\s+(.*?)\s*$/;
// 公開側に出してはいけない付録の種類（拡張子）
const APPENDIX_EXT = ['html', 'zip', 'pdf'];

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const extOf = (name) => String(name).split('.').pop().toLowerCase();

/** 空白・記号・全角半角の差を落として、行を比べられる形にする。 */
const normalizeLine = (s) => s.normalize('NFKC').replace(/[\s\p{P}\p{S}]/gu, '');

/** 本文（frontmatter を除く）の境界見出し（H2）の行番号。コードフェンスの中は数えない。 */
function boundaryLineIndexes(body, boundary) {
  const re = boundaryHeadingRe(boundary);
  const hits = [];
  let fenced = false;
  body.split('\n').forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    const m = !fenced && line.match(HEADING_RE);
    if (m && re.test(m[1].trim())) hits.push(i);
  });
  return hits;
}

/**
 * 全文の原稿から見本を作る。境界見出しより前だけを残し、previewOnly・publicationHold を付け、公開 ID・URL・noteStatus を落とす。
 * 境界見出しが 0 件・2 件以上、または previewOnly 済みの入力（見本から全文へは戻せない）なら投げる。
 * @param {string} fullSrc 全文の原稿（frontmatter つき）
 * @returns {{ text: string, hash: string }} 見本の原稿と、previewHashes に登録する本文 sha256
 */
export function buildPreview(fullSrc) {
  if (typeof fullSrc !== 'string' || !/^---\r?\n/.test(fullSrc)) throw new Error('見本の元の原稿に frontmatter がありません');
  const fm = matter(fullSrc, {});
  if (fm.data.previewOnly === true || String(fm.data.previewOnly) === 'true') throw new Error('入力は既に previewOnly の見本です。全文から作り直してください');
  const boundary = resolvePaidBoundary({ paidBoundary: frontmatterValue(fullSrc, 'paidBoundary') });
  const lines = fm.content.replace(/\r\n?/g, '\n').split('\n');
  const hits = boundaryLineIndexes(lines.join('\n'), boundary);
  if (hits.length !== 1) throw new Error(`有料境界の見出しが ${hits.length} 件あります（1 件だけ必要）`);
  const data = { ...fm.data };
  for (const k of [...PUBLISHED_KEYS, 'noteStatus', 'noteDraftId']) delete data[k];
  data.notePricing = 'paid';
  data.paidBoundary = boundary;
  data.previewOnly = true;
  data.publicationHold = true;
  const body = lines.slice(0, hits[0]).join('\n').replace(/\s+$/, '') + '\n';
  const text = matter.stringify(body, data);
  return { text, hash: previewBodyHash(matter(text, {}).content) };
}

/**
 * 公開側（見本と、公開側に置く任意のファイル群）に有料側が混ざっていないかを調べる。件数と種類だけを返す。
 * @param {object} p
 * @param {string} p.fullSrc 全文の原稿（非公開保管側）
 * @param {string} p.previewSrc 見本の原稿
 * @param {{name:string, bytes:Buffer|string}[]} [p.publicFiles] 公開側に置くファイル
 * @param {{name:string, bytes:Buffer|string}[]} [p.paidAppendices] 非公開側の付録（HTML・ZIP・PDF。内容の sha256 で照合する）
 * @returns {{ ok: boolean, inconclusive: boolean, boundaryHeadings: number, paidLines: number, appendixFiles: number,
 *   appendixByType: Record<string, number>, checkedLines: number, checkedFiles: number }}
 *   checkedLines・checkedFiles が 0 なら「混入なし」ではなく検査不成立（inconclusive）
 */
export function scanPreviewLeaks({ fullSrc, previewSrc, publicFiles = [], paidAppendices = [] }) {
  const boundary = resolvePaidBoundary({ paidBoundary: frontmatterValue(fullSrc, 'paidBoundary') });
  const full = matter(fullSrc, {}).content.replace(/\r\n?/g, '\n');
  const freeLines = new Set();
  const paidLines = new Set();
  const at = boundaryLineIndexes(full, boundary)[0];
  full.split('\n').forEach((line, i) => {
    const n = normalizeLine(line);
    if (n.length < MIN_PAID_LINE_LENGTH) return;
    (at !== undefined && i >= at ? paidLines : freeLines).add(n);
  });
  // 無料側にもある行は、有料側の証拠にならない
  for (const n of freeLines) paidLines.delete(n);

  const previewBody = matter(previewSrc, {}).content.replace(/\r\n?/g, '\n');
  const boundaryHeadings = boundaryLineIndexes(previewBody, boundary).length;
  const texts = [normalizeLine(previewBody)];
  const paidHashes = new Set(paidAppendices.map((f) => sha256(f.bytes)));
  const appendixByType = {};
  let checkedFiles = 0;
  for (const f of publicFiles) {
    const ext = extOf(f.name);
    checkedFiles++;
    if (APPENDIX_EXT.includes(ext) && paidHashes.has(sha256(f.bytes))) appendixByType[ext] = (appendixByType[ext] || 0) + 1;
    if (ext !== 'zip' && ext !== 'pdf') texts.push(normalizeLine(Buffer.from(f.bytes).toString('utf8')));
  }
  const leaked = [...paidLines].filter((n) => texts.some((t) => t.includes(n))).length;
  const appendixFiles = Object.values(appendixByType).reduce((a, b) => a + b, 0);
  const inconclusive = paidLines.size === 0 || (paidAppendices.length > 0 && checkedFiles === 0);
  return {
    ok: !inconclusive && boundaryHeadings === 0 && leaked === 0 && appendixFiles === 0,
    inconclusive,
    boundaryHeadings,
    paidLines: leaked,
    appendixFiles,
    appendixByType,
    checkedLines: paidLines.size,
    checkedFiles,
  };
}
