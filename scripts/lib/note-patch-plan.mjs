/**
 * note-patch-plan.mjs — 公開時の原稿と今の原稿の差分から、部分更新（note-patch-body）の指示を作る純関数。
 *
 * なぜ要るか: 全文の貼り直しは PDF 添付のカードごと本文を消すので、同じ PDF を毎回上げ直していた
 * （2026-12-25 は 71 記事で 89 回。直した行は中央値 6 行で、65 本中 52 本は文の書き換えだけだった）。
 * 文の書き換えと段落の追加だけで表せる差分は ops にし、それ以外（削除・画像・URL カード・表・太字をまたぐ直しなど）は
 * reason を返して、呼び出し側（note-sync-routine）が従来どおり全文の貼り直しに回す。
 */
import { stripHtmlComments } from './strip-markup.mjs';

const IMAGE_RE = /^\s*!\[/;
const URL_ONLY_RE = /^\s*https?:\/\/\S+\s*$/;
const HR_RE = /^\s*(-{3,}|\*{3,}|_{3,})\s*$/;
/** 行の種類を決める接頭辞。種類が変わる差分は部分更新で表せない。 */
const PREFIX_RE = /^\s*(#{2,4}\s+|[-*+]\s+|\d+[.)]\s+|>\s?|\|)?/;
/** 文字の飾り・リンク・裸の URL。エディタではテキストノードがここで切れる。 */
const MARKUP_RE = /\*\*|\[|\]\([^)]*\)|`|~~|[<>|]|https?:\/\/\S+/g;
const MIN_FROM = 6;

/** 公開本文になる行（frontmatter・コメント・H1・空行を除く）。 */
export function publishedLines(raw) {
  const body = raw.replace(/^﻿/, '').replace(/\r\n/g, '\n').replace(/^---\n[\s\S]*?\n---\n*/, '');
  return stripHtmlComments(body, { eatNewline: true }).trim().replace(/^#\s+.*\n+/, '')
    .split('\n').map((l) => l.trimEnd()).filter((l) => l.trim());
}

const isOpaque = (line) => IMAGE_RE.test(line) || URL_ONLY_RE.test(line) || HR_RE.test(line);
const prefixOf = (line) => line.match(PREFIX_RE)[0];
const plain = (s) => s.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*\*|`|~~/g, '');
/** エディタの innerText に相当する文字列（画像・URL カード・区切り線は出ない）。 */
const visible = (line) => (isOpaque(line) ? '' : plain(line.slice(prefixOf(line).length)).trim());

const countIn = (text, needle) => text.split(needle).length - 1;

/** 行の差分（LCS）。変わった塊を [{ at, del, add }]（at は旧版の行番号）で返す。 */
export function diffHunks(a, b) {
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let e = 0;
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  const x = a.slice(s, a.length - e); const y = b.slice(s, b.length - e);
  const L = Array.from({ length: x.length + 1 }, () => new Uint16Array(y.length + 1));
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) L[i][j] = x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const hunks = [];
  let cur = null; let i = 0; let j = 0;
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) { cur = null; i++; j++; continue; }
    if (!cur) hunks.push(cur = { at: s + i, del: [], add: [] });
    if (j >= y.length || (i < x.length && L[i + 1][j] >= L[i][j + 1])) cur.del.push(x[i++]); else cur.add.push(y[j++]);
  }
  return hunks;
}

/** 1 行の書き換え。飾りをまたがない範囲で、本文に 1 か所だけの from を選ぶ。 */
function replaceOp(oldLine, newLine, texts) {
  if (isOpaque(oldLine) || isOpaque(newLine)) return { reason: '画像・URL・区切り線の差し替え' };
  const prefix = prefixOf(oldLine);
  if (prefix !== prefixOf(newLine) || prefix.trim() === '|') return { reason: '行の種類が変わる・表の直し' };
  let p = 0;
  while (p < oldLine.length && p < newLine.length && oldLine[p] === newLine[p]) p++;
  let q = 0;
  while (q < oldLine.length - p && q < newLine.length - p && oldLine[oldLine.length - 1 - q] === newLine[newLine.length - 1 - q]) q++;
  // 変わった範囲を含む、飾りの無い区間 [lo, hi]
  let lo = prefix.length; let hi = oldLine.length;
  for (const m of oldLine.matchAll(MARKUP_RE)) {
    const end = m.index + m[0].length;
    if (end <= p) lo = Math.max(lo, end);
    else if (m.index >= oldLine.length - q) hi = Math.min(hi, m.index);
    else return { reason: '太字・リンクをまたぐ直し' };
  }
  const added = newLine.slice(p, newLine.length - q);
  if (p < lo || oldLine.length - q > hi || added.search(MARKUP_RE) >= 0) return { reason: '太字・リンクをまたぐ直し' };
  let l = p; let r = oldLine.length - q;
  for (;;) {
    const from = oldLine.slice(l, r);
    const to = oldLine.slice(l, p) + added + oldLine.slice(oldLine.length - q, r);
    const whole = l === lo && r === hi;
    if (from && (from.length >= MIN_FROM || whole) && !to.includes(from)
      && texts.reduce((n, t) => n + countIn(t, from), 0) === 1) return { op: { op: 'replace', from, to, count: 1 } };
    if (whole) return { reason: '直す箇所を 1 か所に絞れない' };
    if (l > lo) l--;
    if (r < hi) r++;
  }
}

/** 足す行をエディタのブロックに直す。素の段落・見出し・箇条書きだけを受け付ける。 */
function toBlock(line) {
  if (isOpaque(line)) return null;
  const prefix = prefixOf(line).trim();
  const text = line.slice(prefixOf(line).length).trim();
  if (!text || text.search(MARKUP_RE) >= 0) return null;
  if (!prefix) return { tag: 'P', text };
  if (/^#{2,3}$/.test(prefix)) return { tag: `H${prefix.length}`, text };
  return /^[-*+]$/.test(prefix) ? { tag: 'LI', text } : null;
}

/** 箇条書きの続きの行だけを詰めて、段落の間は空ける（原稿と同じ書き方で貼る）。 */
const toMarkdown = (lines) => lines.map((l, i) => (i && !(toBlock(l).tag === 'LI' && toBlock(lines[i - 1]).tag === 'LI') ? `\n${l}` : l)).join('\n');

/**
 * 旧版（公開中）→ 新版の差分を ops にする。
 * @param {string} oldRaw 台帳のハッシュに一致する版の原稿
 * @param {string} newRaw 今の原稿
 * @param {{ paidBoundary?: string|null }} [opts] 有料記事の境界の見出し（足す段落が無料側か有料側かを ops に書く）
 * @returns {{ ops: object[] } | { reason: string }}
 */
export function buildPatchOps(oldRaw, newRaw, { paidBoundary = null } = {}) {
  const a = publishedLines(oldRaw); const b = publishedLines(newRaw);
  const hunks = diffHunks(a, b);
  if (!hunks.length) return { reason: '公開本文に差が無い' };
  const re = paidBoundary ? new RegExp(`^##\\s+(${paidBoundary})`) : null;
  const paidFrom = re ? a.findIndex((l) => re.test(l.trim())) : -1;
  if (re && paidFrom < 0) return { reason: '旧版に有料境界の見出しが無い' };
  const texts = a.map(visible);
  const ops = [];
  for (const h of hunks) {
    if (h.del.length && h.del.length === h.add.length) {
      for (let k = 0; k < h.del.length; k++) {
        const r = replaceOp(h.del[k], h.add[k], texts);
        if (r.reason) return r;
        ops.push(r.op);
        texts[h.at + k] = visible(h.add[k]);
      }
    } else if (!h.del.length) {
      const blocks = h.add.map(toBlock);
      if (blocks.includes(null)) return { reason: '足す行に画像・URL・太字・表などがある' };
      const prev = h.at > 0 ? texts[h.at - 1] : '';
      if (!prev) return { reason: '足す場所の直前が文ではない（先頭・画像・URL・区切り線の直後）' };
      if (texts.filter((t) => t === prev).length !== 1) return { reason: '足す場所を 1 か所に絞れない' };
      if (re && h.at === paidFrom) return { reason: '有料境界の直前に足す' };
      ops.push({ op: 'insert-blocks', after: prev, blocks, markdown: toMarkdown(h.add), side: re ? (h.at < paidFrom ? 'free' : 'paid') : null });
    } else return { reason: '行の削除・行数の変わる書き換え' };
  }
  for (const o of ops) if (o.op === 'replace' && texts.some((t) => t.includes(o.from))) return { reason: '直した後の本文に元の文が残る' };
  return { ops };
}
