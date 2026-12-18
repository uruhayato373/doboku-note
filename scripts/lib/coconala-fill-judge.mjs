/**
 * 出品フォームへの入力の結果（log・warnings）から、欄が見つからなかったものを集めて成否を決める純関数（DN-0894）。
 */
/** 欄の特定に失敗したことを表す文言（log の「selector 不在」「未検出」と warnings の「見つからない」） */
const MISSING_FIELD_RE = /selector 不在|未検出|見つからない/;

/**
 * 充填の結果から、欄が見つからなかったものを取り出して成否を決める（純関数・DN-0894）。
 * 旧画面向けの fillIfPresent は「selector 不在」を log に書くだけで、dry-run は ok を返していた
 * （公開中の出品の新しい編集画面で本文の欄を見つけられないまま成功に見えた）。
 * 欄が見つからないものは dry-run でも --commit でも失敗にする。--commit はそれ以外の warnings でも止める（従来どおり）。
 * @param {{log?: string[], warnings?: string[], commit?: boolean}} p
 * @returns {{ok: boolean, missing: string[], blocking: string[]}} missing は欄の名前つきの行、blocking は止める理由の全部
 */
export function judgeFillResult({ log = [], warnings = [], commit = false } = {}) {
  const missing = [...log.filter((l) => /selector 不在|未検出/.test(l)), ...warnings.filter((w) => MISSING_FIELD_RE.test(w))];
  const blocking = commit ? [...new Set([...missing, ...warnings])] : missing;
  return { ok: blocking.length === 0, missing, blocking };
}
