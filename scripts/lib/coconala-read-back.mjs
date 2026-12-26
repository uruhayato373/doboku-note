/**
 * coconala-read-back.mjs — 出品の編集で、保存後に読み直した画面が正本どおりかを決める純関数（DN-0894・DN-1142）。
 * 画面の操作と読み取りは coconala-form.mjs。ここは読んだ値だけを受け取るので、ブラウザ無しで試験できる。
 */

/**
 * 画像の差し替え後の状態を判定する（純関数・DN-1142）。
 * replaceImage の ok:true は「入れた」だけで、古い画像が先頭に残っていても返っていた。
 * 保存後に読み直した画像の識別子（src か背景 URL）の並びで、1 枚だけ・先頭が差し替え前と違うことを確かめる。
 * @param {{beforeFirst: string|null, after: string[]}} p
 * @returns {{ok:boolean, reason?:string}}
 */
export function judgeImageReplace({ beforeFirst, after }) {
  const list = Array.isArray(after) ? after.filter(Boolean) : [];
  if (list.length === 0) return { ok: false, reason: '差し替え後に画像が 0 枚（読み取れない or 消えた）' };
  if (list.length !== 1) return { ok: false, reason: `差し替え後の画像が ${list.length} 枚（1 枚だけのはず）` };
  if (beforeFirst && list[0] === beforeFirst) return { ok: false, reason: '先頭の画像が差し替え前と同じ（古い画像が残っている）' };
  return { ok: true };
}

/**
 * 保存後に編集画面を開き直して読んだ値（readServiceForm）と、入れたはずの値（fields）の食い違い（純関数）。
 * なぜ要るか: 2026-11-28、経験記述 合格診断の FAQ の回答が、送信は「成功」と出るのに保存されていなかった
 * （本文は新しい文になり、FAQ だけ古いまま・DN-1315）。送信の成否だけでは更新できたと言えない。
 * 比べるのは文字の欄（title・catchphrase・body・purchaseNote・FAQ）。空白と改行の差は無視する。
 */
export function diffServiceFields(fields, read) {
  const norm = (s) => String(s ?? '').replace(/\r\n/g, '\n').replace(/[ \t　]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
  const out = [];
  const cmp = (label, want, got) => { if (want !== undefined && norm(want) !== norm(got)) out.push({ field: label, want: norm(want).slice(0, 40), got: norm(got).slice(0, 40) }); };
  if (fields.title !== undefined) cmp('title', String(fields.title).replace(/ます$/, ''), read.title);
  cmp('catchphrase', fields.catchphrase, read.catchphrase);
  cmp('body', fields.body, read.body);
  cmp('purchaseNote', fields.purchaseNote, read.purchaseNote);
  if (fields.priceYen !== undefined) cmp('price', `${Number(fields.priceYen).toLocaleString('en-US')}円`, read.price);
  if (fields.deliveryDays !== undefined) cmp('delivery', String(fields.deliveryDays), read.deliveryDays);
  if (fields.faq?.length) {
    if ((read.faq || []).length !== fields.faq.length) out.push({ field: 'faq', want: `${fields.faq.length} 件`, got: `${(read.faq || []).length} 件` });
    else fields.faq.forEach((f, i) => { cmp(`faq[${i}].q`, f.q, read.faq[i].q); cmp(`faq[${i}].a`, f.a, read.faq[i].a); });
  }
  return out;
}

/** diffServiceFields が実際に比べる欄。ここに無い欄（カテゴリ・チェック欄など）は読み直しても照合していない */
export const READ_BACK_FIELDS = ['title', 'catchphrase', 'body', 'purchaseNote', 'priceYen', 'deliveryDays', 'faq'];

/** その出品の編集画面の URL か（番号は前方一致で通さない） */
export function isServiceEditUrl(url, numericId) {
  return /^\d+$/.test(String(numericId)) && String(url).match(/\/mypage\/services\/(\d+)(?:[/?#]|$)/)?.[1] === String(numericId);
}

/**
 * 保存後の読み直しの判定（純関数・DN-0894）。別の出品・ログイン画面を読んだとき、欄を 1 つも読めないとき、比べた欄が 0 のときは ok にしない。
 * @param {{ url: string, numericId: string, fields: Record<string, any>, read: Record<string, any> | null }} p
 * @returns {{ ok: boolean, compared: string[], unchecked: string[], diffs: any[], reason: string|null }}
 */
export function judgeReadBack({ url, numericId, fields, read }) {
  const sent = Object.keys(fields).filter((k) => fields[k] !== undefined && !(Array.isArray(fields[k]) && !fields[k].length));
  const compared = sent.filter((k) => READ_BACK_FIELDS.includes(k));
  const unchecked = sent.filter((k) => !READ_BACK_FIELDS.includes(k));
  const fail = (reason, diffs = []) => ({ ok: false, compared, unchecked, diffs, reason });
  if (!isServiceEditUrl(url, numericId)) return fail('保存後に対象の出品の編集画面へ戻れない（別の出品かログイン画面）');
  if (!read || READ_BACK_FIELDS.every((k) => { const v = read[k === 'priceYen' ? 'price' : k]; return v == null || (Array.isArray(v) && !v.length); })) return fail('保存後の編集画面から欄を 1 つも読めない');
  if (!compared.length) return fail('読み直しで比べられる欄が 1 つも無い（画面で確かめる）');
  const diffs = diffServiceFields(fields, read);
  return diffs.length ? fail(`${diffs.length} 欄が正本と違う`, diffs) : { ok: true, compared, unchecked, diffs, reason: null };
}
