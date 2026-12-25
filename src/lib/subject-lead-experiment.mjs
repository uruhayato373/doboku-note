/**
 * DN-1437: 建設部門の道路・土質及び基礎の記事の冒頭に「この科目の過去問と答案例」を出す比較。
 * 訪問者ごとに半数を「案内あり（lead）」「案内なし（control）」に固定し、同じ科目の商品へのクリックを読む。
 *
 * SUBJECT_LEAD_ENABLED が false の間は、割当・表示・計測のどれも動かない（部品は何も描かず、<head> の処理も空）。
 * 始める条件: 同じページを使う EXP-055（転職広告の出し分け）と EXP-081（本文の教材カード）の判定が済み、
 * 実験台帳に登録してから true にする。止めるときは false に戻すだけでよい（保存した割当は残っても使われない）。
 */
export const SUBJECT_LEAD_ENABLED = false;
export const SUBJECT_LEAD_ID = 'DN-1437';
export const SUBJECT_LEAD_ARMS = ['control', 'lead'];
export const SUBJECT_LEAD_KEY = `doboku-note:${SUBJECT_LEAD_ID}:arm`;
export const SUBJECT_LEAD_SUBJECTS = { road: '道路', geotechnical: '土質及び基礎' };
const YEARS = ['r08', 'r07', 'r06'];

/** 記事の slug から対象の科目を返す。対象外（ほかの科目・資格トップ・学習法）は null */
export function subjectOfLeadPage(slug) {
  const year = /^pe-construction-(r0\d)-(road|geotechnical)(?:-i{1,3}-\d(?:-\d)?)?$/.exec(slug);
  if (year) return { subject: year[2], year: year[1] };
  const theme = /^pe-construction-(road|geotechnical|soil-foundation)-(?:exam-themes|ronbun-keyword)$/.exec(slug);
  return theme ? { subject: theme[1] === 'soil-foundation' ? 'geotechnical' : theme[1], year: null } : null;
}

/** 案内先。過去問は今読んでいる年度と違う最新の年度、答案例は同じ科目の教材だけ */
export function subjectLeadTargets(slug) {
  const page = subjectOfLeadPage(slug);
  if (!page) return null;
  const year = YEARS.find((y) => y !== page.year);
  return { subject: page.subject, label: SUBJECT_LEAD_SUBJECTS[page.subject], year, pastExamSlug: `pe-construction-${year}-${page.subject}`, magazineId: `pe-construction-${page.subject}-magazine` };
}

export function assignSubjectLeadArm(storage, random = Math.random) {
  try {
    const saved = storage?.getItem(SUBJECT_LEAD_KEY);
    if (SUBJECT_LEAD_ARMS.includes(saved)) return saved;
  } catch { /* 保存を拒否されてもページは表示する */ }
  const arm = SUBJECT_LEAD_ARMS[random() < 0.5 ? 0 : 1];
  try { storage?.setItem(SUBJECT_LEAD_KEY, arm); } catch { /* ページ内で固定する */ }
  return arm;
}

/** <head> の描画前の処理。無効の間は空文字（割当を保存しない） */
export const subjectLeadScript = (enabled = SUBJECT_LEAD_ENABLED) => enabled
  ? `(function(){var k='${SUBJECT_LEAD_KEY}',v;try{v=localStorage.getItem(k)}catch(e){}if(v!=='control'&&v!=='lead'){v=Math.random()<0.5?'control':'lead';try{localStorage.setItem(k,v)}catch(e){}}document.documentElement.setAttribute('data-subject-lead',v)})()`
  : '';

/** 商品が、読んでいる記事と同じ科目か（主要指標の分子。別科目・必須 I だけの商品は入れない） */
export const isSameSubjectProduct = (subject, productId) => new RegExp(`^pe-construction-${subject}-`).test(productId ?? '');

/** event_label。個人情報は入れない */
export const subjectLeadLabel = (arm, subject, what) => `${SUBJECT_LEAD_ID}|${arm}|${subject}|${what}`;
export function parseSubjectLeadLabel(label) {
  const [id, arm, subject, what, extra] = String(label).split('|');
  return id === SUBJECT_LEAD_ID && SUBJECT_LEAD_ARMS.includes(arm) && Object.hasOwn(SUBJECT_LEAD_SUBJECTS, subject) && what && extra === undefined ? { arm, subject, what } : null;
}
