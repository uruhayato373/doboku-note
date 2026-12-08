/**
 * 技術士第一次試験の過去問ページの科目（slug の末尾）と表示名の一覧。並びは一覧の表の列の順。
 * 一覧の表（CategorySections）と note の案内（magazine-placement）が読む。
 * 検査スクリプト（scripts/checks/check-pe-first-stage-historical.mjs・lint-mdx-mobile.mjs）は .mjs なので別に持つ。
 */
export const PE_FIRST_STAGE_SUBJECTS = [
  { key: 'aptitude', column: '適性科目', label: '適性' },
  { key: 'basic', column: '基礎科目', label: '基礎' },
  { key: 'construction', column: '専門科目（建設）', label: '建設' },
  { key: 'water-supply', column: '専門科目（上下水道）', label: '上下水道' },
  { key: 'sanitary-engineering', column: '専門科目（衛生工学）', label: '衛生工学' },
  { key: 'fisheries', column: '専門科目（水産）', label: '水産' },
  { key: 'management-engineering', column: '専門科目（経営工学）', label: '経営工学' },
  { key: 'information-engineering', column: '専門科目（情報工学）', label: '情報工学' },
  { key: 'applied-science', column: '専門科目（応用理学）', label: '応用理学' },
  { key: 'environment', column: '専門科目（環境）', label: '環境' },
] as const;

export type PeFirstStageSubject = (typeof PE_FIRST_STAGE_SUBJECTS)[number]['key'];

/** 専門科目の note 教材（建設部門向け）の収録外の部門。基礎・適性だけを案内する */
export const PE_FIRST_STAGE_OTHER_DEPTS: ReadonlySet<PeFirstStageSubject> = new Set([
  'fisheries', 'sanitary-engineering', 'management-engineering', 'information-engineering', 'applied-science', 'environment',
]);
