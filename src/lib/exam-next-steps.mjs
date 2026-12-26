/**
 * 試験の予定から戻るサイトのページ（申込の準備・復習・結果の後）。予定ファイル（exam-ics.mjs）と /tools/study-plan が使う。
 * 行き先が無い試験は資格ハブへ戻す（ハブの URL は呼ぶ側が route-paths の examHubPath で渡す）。
 */

/** 資格 id と記事の置き場（カテゴリ）が違うものだけ */
const CATEGORY = {
  'pipe-work-1': 'pipe-work',
  'pipe-work-2': 'pipe-work',
  'pavement-1': 'pavement',
  'pavement-2': 'pavement',
  'building-construction-1': 'building-construction',
  'building-construction-2': 'building-construction',
  'assistant-surveyor': 'surveyor',
};

export const hubCategory = (examId) => CATEGORY[examId] ?? examId;

const APPLICATION = {
  'civil-construction-1': '/tools/juken-shikaku?type=civil&grade=civil-1',
  'civil-construction-2': '/tools/juken-shikaku?type=civil&grade=civil-2',
  'concrete-engineer': '/tools/juken-shikaku?type=concrete-engineer',
  'concrete-chief-engineer': '/tools/juken-shikaku?type=concrete-chief',
  surveyor: '/tools/juken-shikaku?type=surveyor',
  'assistant-surveyor': '/tools/juken-shikaku?type=surveyor',
  rccm: '/tools/juken-shikaku?type=rccm',
};
const REVIEW = {
  'civil-construction-1': '/tools/kakomon-quiz',
  'pe-first-stage': '/tools/kakomon-quiz/pe-first-stage',
};
const AFTER_RESULT = {
  'civil-construction-1': '/exam/civil-construction-1/guide/after-pass',
  'civil-construction-2': '/exam/civil-construction-2/guide/after-pass',
  'pe-first-stage': '/exam/pe-first-stage/guide/after-pass',
};

/** @returns {Record<'application' | 'exam' | 'result', { href: string, label: string }>} key は日程の kind */
export function nextSteps(examId, hubPath) {
  return {
    application: { href: APPLICATION[examId] ?? hubPath, label: APPLICATION[examId] ? '申込の準備: 条件と提出書類を確かめる' : '申込の準備: 試験の案内を確かめる' },
    exam: { href: REVIEW[examId] ?? hubPath, label: REVIEW[examId] ? '復習: 過去問を演習する' : '復習: 過去問と教材を開く' },
    result: { href: AFTER_RESULT[examId] ?? hubPath, label: AFTER_RESULT[examId] ? '結果が出たあと: 合格後の進み方' : '結果が出たあと: 次の準備を選ぶ' },
  };
}
