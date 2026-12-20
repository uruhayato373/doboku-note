// EXP-081: 本文と中間の新しい教材カードと従来の文字版を訪問者ごとに比較する。
// 記事末は文字版固定。旧 EXP-053 と割当・集計を共有しない。
export const NOTE_BODY_EXPERIMENT_ID = 'EXP-081';
export const NOTE_BODY_VARIANTS = ['study', 'text'];
export const NOTE_BODY_VARIANT_KEY = `doboku-note:${NOTE_BODY_EXPERIMENT_ID}:variant`;
export const NOTE_BODY_EXPERIMENT_EVENTS = ['note_body_experiment_impression', 'note_body_experiment_click', 'note_body_experiment_view', 'note_body_experiment_end'];

/** storage が使えない・壊れているときは random で決め、保存に失敗しても戻り値をそのページで使う */
export function assignNoteBodyVariant(storage, random = Math.random) {
  try {
    const saved = storage?.getItem(NOTE_BODY_VARIANT_KEY);
    if (NOTE_BODY_VARIANTS.includes(saved)) return saved;
  } catch { /* 保存を拒否されてもページは表示する */ }
  const variant = NOTE_BODY_VARIANTS[random() < 0.5 ? 0 : 1];
  try { storage?.setItem(NOTE_BODY_VARIANT_KEY, variant); } catch { /* ページ内で固定する */ }
  return variant;
}

/** <head> に置く描画前のスクリプト。assignNoteBodyVariant と同じ判定（テストで突き合わせる） */
export const NOTE_BODY_VARIANT_SCRIPT = `(function(){var k='${NOTE_BODY_VARIANT_KEY}',v;try{v=localStorage.getItem(k)}catch(e){}if(v!=='study'&&v!=='text'){v=Math.random()<0.5?'study':'text';try{localStorage.setItem(k,v)}catch(e){}}document.documentElement.setAttribute('data-note-body-variant',v)})()`;

/** event_label。案・置き場所・note の CTA ラベル（<商品ID>:<面>）を並べる。個人情報は含めない */
export function noteBodyExperimentLabel(variant, placement, ctaLabel) {
  return `${NOTE_BODY_EXPERIMENT_ID}|${variant}|${placement}|${ctaLabel}`;
}

export function parseNoteBodyExperimentLabel(label) {
  const [experiment, variant, placement, ctaLabel, extra] = String(label).split('|');
  if (experiment !== NOTE_BODY_EXPERIMENT_ID || !NOTE_BODY_VARIANTS.includes(variant) || !['article-body', 'article-mid'].includes(placement) || !ctaLabel || extra !== undefined) return null;
  return { experiment, variant, placement, ctaLabel, productId: ctaLabel.split(':')[0] };
}
