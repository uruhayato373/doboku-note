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
 * 引用・共有用の文面（ページ名・確認日・URL・公式の出典）。
 * @param {{ title: string, url: string, checkedOn: string, sources: readonly { label: string, href: string }[] }} input
 */
export function citationText({ title, url, checkedOn, sources }) {
  return [`${title}（doboku-note、${checkedOn}確認）`, url, ...sources.map((s) => `出典: ${s.label} ${s.href}`)].join('\n');
}
