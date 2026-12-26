/* global URLSearchParams */

/**
 * 結果・確認票の共有リンク。URL に入れるのは、あらかじめ決めた条件（選択肢・数値・チェック）だけ。
 * 氏名や自由入力は schema に型が無いので入れられない。知らないキーと範囲外の値は読み捨てる。
 *
 * @typedef {{ type: 'enum', values: readonly string[] }
 *   | { type: 'number', min: number, max: number }
 *   | { type: 'flag' }
 *   | { type: 'list', values: readonly string[] }} Field
 * @typedef {Record<string, Field>} Schema
 */

/** @param {Field} field @param {unknown} raw */
function clean(field, raw) {
  if (field.type === 'enum') return typeof raw === 'string' && field.values.includes(raw) ? raw : undefined;
  if (field.type === 'flag') return raw === true || raw === '1' ? true : undefined;
  if (field.type === 'number') {
    if (raw === '' || raw === null || raw === undefined) return undefined;
    const n = Number(raw);
    return Number.isFinite(n) && n >= field.min && n <= field.max ? n : undefined;
  }
  const items = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split('.') : [];
  const kept = field.values.filter((v) => items.includes(v));
  return kept.length > 0 ? kept : undefined;
}

/**
 * location.search から schema にある条件だけを取り出す。
 * @param {string} search @param {Schema} schema @returns {Record<string, any>}
 */
export function readShareParams(search, schema) {
  const query = new URLSearchParams(search);
  /** @type {Record<string, any>} */
  const out = {};
  for (const [key, field] of Object.entries(schema)) {
    const value = clean(field, query.get(key));
    if (value !== undefined) out[key] = value;
  }
  return out;
}

/**
 * 共有リンク。state のうち schema にある条件だけを、schema の順で並べる（計測用のパラメータは足さない）。
 * @param {string} url 正規 URL
 * @param {Record<string, unknown>} state @param {Schema} schema
 */
export function buildShareUrl(url, state, schema) {
  const query = new URLSearchParams();
  for (const [key, field] of Object.entries(schema)) {
    const value = clean(field, state[key]);
    if (value === undefined) continue;
    query.set(key, Array.isArray(value) ? value.join('.') : value === true ? '1' : String(value));
  }
  const s = query.toString();
  return s ? `${url}?${s}` : url;
}

/**
 * 引用・共有用の文面（ページ名・日付・URL・公式の出典）。日付は、道具なら確認日、記事なら更新日。
 * @param {{ title: string, url: string, checkedOn: string, sources: readonly { label: string, href: string }[], dateLabel?: string }} input
 */
export function citationText({ title, url, checkedOn, sources, dateLabel = '確認' }) {
  return [`${title}（doboku-note、${checkedOn}${dateLabel}）`, url, ...sources.map((s) => `出典: ${s.label} ${s.href}`)].join('\n');
}

/**
 * 記事の見出しへのリンク。正規 URL から組み立て、開いている画面の URL（計測の印・入力した条件）は使わない。
 * @param {string} url 正規 URL @param {string} id 見出しの id（空ならページの先頭）
 */
export const sectionUrl = (url, id) => (id ? `${url}#${encodeURIComponent(id)}` : url);

/**
 * 共有リンクを出す見出し。過去問は全部の見出し、ほかの記事は表のある H2・H3 だけ。
 * @param {string} body @param {readonly { id: string, text: string }[]} headings @param {boolean} everyHeading
 */
export function shareSections(body, headings, everyHeading) {
  if (everyHeading) return headings.map(({ id, text }) => ({ id, label: text }));
  const blocks = body.split(/^(?=#{2,3} )/m).filter((b) => /^#{2,3} /.test(b));
  // 見出しの並びは本文の順と同じ。同じ題名が 2 回あっても取り違えないよう、前から順に対応させる
  let from = 0;
  const out = [];
  for (const block of blocks) {
    const at = headings.findIndex((h, i) => i >= from && block.slice(0, block.indexOf('\n')).replace(/[*`]/g, '').includes(h.text));
    if (at < 0) continue;
    from = at + 1;
    if (/^\|.*\|\s*$/m.test(block)) out.push({ id: headings[at].id, label: headings[at].text });
  }
  return out;
}
