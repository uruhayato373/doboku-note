/**
 * 技術士一次の過去問 PDF（pe1-takuitsu-pdf）の収録範囲で、案内する教材と注意書きを決める。
 * 記事の冒頭 CTA（magazine-placement）と演習の結果画面が同じ判定を使う。収録範囲は商品台帳の pageMatch が持つ。
 */

const SPECIALTY_SUBJECTS = ['construction', 'water-supply'];

export const pe1PdfCovers = (pageMatch, year, subject) => new RegExp(pageMatch).test(`pe-first-stage-${year}-${subject}`);

export const peDeptScopeNotice = (dept) =>
  `基礎・適性科目の復習に使える教材です。収録の専門科目は建設部門向けで、${dept}の専門科目は含みません。`;

/**
 * 演習の結果に出す教材。product: 'pdf'＝過去問 PDF 合本 / 'review'＝年度に依存しない暗記ノート。
 * @param {{ pageMatch: string, questions: readonly { year: string, subject?: string }[], specialty: string | null }} input
 */
export function pe1ResultProduct({ pageMatch, questions, specialty }) {
  // 出題に専門科目があればその部門、基礎・適性だけなら選んでいる部門
  const departments = questions.map((q) => q.subject).filter((s) => SPECIALTY_SUBJECTS.includes(s));
  const waterSupply = departments.length > 0 ? departments.includes('water-supply') : specialty === 'water-supply';
  if (waterSupply) return { product: 'review', notice: peDeptScopeNotice('上下水道部門') };
  const covered = questions.filter((q) =>
    pe1PdfCovers(pageMatch, q.year, q.subject === 'water-supply' ? 'construction' : q.subject),
  ).length;
  if (covered === 0) return { product: 'review', notice: null };
  if (covered === questions.length) return { product: 'pdf', notice: null };
  return { product: 'pdf', notice: 'この PDF に収録していない年度の問題も、今回の出題に含まれています。' };
}
