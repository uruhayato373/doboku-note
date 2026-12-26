// EXP-081: 本文と中間の新しい教材カードと従来の文字版を訪問者ごとに比較する。
// 記事末は文字版固定。旧 EXP-053 と割当・集計を共有しない。
export const NOTE_BODY_EXPERIMENT_ID = 'EXP-081';
export const NOTE_BODY_VARIANTS = ['study', 'text'];
export const NOTE_BODY_VARIANT_KEY = `doboku-note:${NOTE_BODY_EXPERIMENT_ID}:variant`;
export const NOTE_BODY_EXPERIMENT_EVENTS = ['note_body_experiment_impression', 'note_body_experiment_click', 'note_body_experiment_view', 'note_body_experiment_end'];

// 2026-12-26: 比較を打ち切り、新しい教材カード（study）を全員に出す。件数が足りず優劣は未判定。戻すときはこの値を 'text' にする
export const NOTE_BODY_ADOPTED = 'study';

/** <head> に置く描画前のスクリプト。全員に採用した案を出し、比較中に保存した割り当ては消す */
export const NOTE_BODY_VARIANT_SCRIPT = `(function(){try{localStorage.removeItem('${NOTE_BODY_VARIANT_KEY}')}catch(e){}document.documentElement.setAttribute('data-note-body-variant','${NOTE_BODY_ADOPTED}')})()`;

/** event_label。案・置き場所・note の CTA ラベル（<商品ID>:<面>）を並べる。個人情報は含めない */
export function noteBodyExperimentLabel(variant, placement, ctaLabel) {
  return `${NOTE_BODY_EXPERIMENT_ID}|${variant}|${placement}|${ctaLabel}`;
}

export function parseNoteBodyExperimentLabel(label) {
  const [experiment, variant, placement, ctaLabel, extra] = String(label).split('|');
  if (experiment !== NOTE_BODY_EXPERIMENT_ID || !NOTE_BODY_VARIANTS.includes(variant) || !['article-body', 'article-mid'].includes(placement) || !ctaLabel || extra !== undefined) return null;
  return { experiment, variant, placement, ctaLabel, productId: ctaLabel.split(':')[0] };
}
