/**
 * standards-article-compare.mjs — 共通仕様書の章を「条」ごとに正本（国交省版）と比べる。
 *
 * なぜ要るか（2026-12-03）: 正本は国交省の HTML 版、地方整備局版は PDF の読み取りなので、行単位の比較では
 * 表の書き方（結合セルの繰り返し・「(同左)」・表が画像）や図の表題の位置の差まで「違い」に出る。
 * 条ごとに、本文（表の外）と表のセルの集合を正規化して比べ、機械で同じと言えないものだけを
 * 「要確認」として台帳（content/sources/standards/comparison-review.json）の判定に回す。
 * 台帳の判定は条の中身の sha256 に結ぶので、どちらかの本文が変われば判定は無効になり、もう一度確かめる。
 */
import { createHash } from 'node:crypto';

const ARTICLE_HEADING = /^(#{2,6}\s+(\d+-\d+-\d+-\d+)[^\n]*)$/mu;

/** MDX の注記・出典の目印・画像・逃がし記号を外し、NFKC にした本文 */
function plain(markdown) {
  return markdown
    .normalize('NFKC')
    .replace(/\{\/\*[\s\S]*?\*\/\}/gu, '')
    .replace(/<SourceRef[^>]*\/>|<ArticleImage[^>]*\/>/gu, '')
    .replace(/\\([\\{}[\]|])/gu, '$1')
    .replace(/&lt;/gu, '<');
}

const squeeze = (text) => text.replace(/[\s#*>`\-—―‐－_:|]/gu, '');

/** 条の中身を、本文（表と図の表題の外）と表のセルの集合に分ける */
export function articleSignature(body) {
  const text = [];
  const cells = new Set();
  for (const line of plain(body).split('\n')) {
    const trimmed = line.trim();
    if (trimmed.startsWith('|')) {
      if (/^\|\s*-/u.test(trimmed)) continue;
      for (const cell of trimmed.split('|')) {
        const value = squeeze(cell);
        if (value && value !== '(同左)' && value !== '同左') cells.add(value);
      }
    } else if (!/^\*\*(表|図)/u.test(trimmed)) {
      text.push(trimmed);
    }
  }
  return { text: squeeze(text.join('')), cells: [...cells].sort() };
}

/** 章の Markdown を条ごとに分ける。番号 → { heading, body, hash, signature } */
export function splitArticles(markdown) {
  const parts = markdown.split(ARTICLE_HEADING);
  const out = new Map();
  // split に 2 つの組があるので 3 つずつ: [前, 見出し行, 番号, 本文, …]
  for (let i = 1; i < parts.length; i += 3) {
    const number = parts[i + 1];
    const body = parts[i + 2].split(/^##\s/mu)[0];
    if (out.has(number)) continue;
    out.set(number, {
      heading: parts[i].replace(/^#+\s+/u, ''),
      body,
      hash: createHash('sha256').update(squeeze(plain(body))).digest('hex').slice(0, 16),
      signature: articleSignature(body),
    });
  }
  return out;
}

export const reviewKey = (target, number, baseHash, targetHash) => `${target}|${number}|${baseHash}|${targetHash}`;

/**
 * 章 1 本を比べる。
 * @param {string} baseMarkdown 正本の章
 * @param {string} targetMarkdown 地方整備局版の章（訂正・追加の差し込みは外してから渡す）
 * @param {{ target: string, review: Record<string, { verdict: 'same'|'different' }> }} options
 * @returns {{ same: string[], different: string[], pending: Array<{ number, key, base, target }>, onlyBase: string[], onlyTarget: string[] }}
 */
export function compareArticles(baseMarkdown, targetMarkdown, { target, review }) {
  const base = splitArticles(baseMarkdown);
  const other = splitArticles(targetMarkdown);
  const result = { same: [], different: [], pending: [], onlyBase: [], onlyTarget: [] };
  for (const [number, a] of base) {
    const b = other.get(number);
    if (!b) { result.onlyBase.push(number); continue; }
    if (a.signature.text === b.signature.text && a.signature.cells.join('|') === b.signature.cells.join('|')) {
      result.same.push(number);
      continue;
    }
    const key = reviewKey(target, number, a.hash, b.hash);
    const verdict = review[key]?.verdict;
    if (verdict === 'same') result.same.push(number);
    else if (verdict === 'different') result.different.push(number);
    else result.pending.push({ number, key, base: a, target: b });
  }
  for (const number of other.keys()) if (!base.has(number)) result.onlyTarget.push(number);
  return result;
}
