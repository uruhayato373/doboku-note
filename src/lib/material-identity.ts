import registry from '../../config/qualification-registry.json';
import { classifyNoteProduct } from './note-product-classification';
import { getMagazine, type MagazineId } from './note-magazines';
import { qualificationLabel } from './qualification-names';

/** 教材の案内で、表紙の画像を見なくても選べるように文字で出す 2 つ（対象の資格・級・部門と、教材の形）。 */
export interface MaterialIdentity {
  /** 例: 技術士｜建設部門・1級土木施工管理技士 */
  readonly audience: string;
  /** 例: 口頭試験の教材・単品 */
  readonly form: string;
}

const FORM = {
  membership: '月額の会員向け教材', oral: '口頭試験の教材', reading: '精読ガイド', pdf: '択一の教材（PDF）',
  notes: '要点・暗記の教材', practice: '練習問題', written: '記述・論文の教材', pack: '教材のセット',
} as const;

const ENGINEER = new Set((registry.qualifications as { id: string; family?: string }[]).filter((q) => q.family === 'professional-engineer').map((q) => q.id));
/** 部門を問わない口頭試験の教材（総合技術監理部門は試問の軸が違うので対象外） */
const ALL_DIVISIONS = new Set(['pe-oral-general-guide']);

/** 資格・級・部門。技術士だけは「技術士｜部門」と分けて書く（同じ口頭試験でも部門で中身が違う） */
export function materialAudience(...qualifications: readonly string[]): string {
  const labels = qualifications.map((id) => {
    const label = qualificationLabel(id);
    if (!ENGINEER.has(id)) return label;
    return `技術士｜${label.replace(/^技術士\s*/, '').replace(/^（(.+)）$/, '$1')}`;
  });
  const engineers = labels.every((l) => l.startsWith('技術士｜'));
  if (engineers) return `技術士｜${labels.map((l) => l.slice(4)).join('・')}`;
  // 1級と2級の両方が対象のときは「1級・2級管工事施工管理技士」とまとめる
  const grades = labels.map((l) => l.match(/^(\d級)(.+)$/));
  const name = grades[0]?.[2];
  return labels.length > 1 && name && grades.every((g) => g?.[2] === name) ? `${grades.map((g) => g![1]).join('・')}${name}` : labels.join('・');
}

export function materialIdentity(id: string): MaterialIdentity | null {
  const product = getMagazine(id as MagazineId);
  const classification = classifyNoteProduct(id);
  if (!product || !classification) return null;
  const qualifications = [...new Set(classification.cells.map((cell) => cell.split(':')[0]!))];
  const form = FORM[classification.material];
  // note のマガジン（/m/）は複数の記事のまとまり、記事（/n/）は 1 つで完結する単品
  const unit = classification.material === 'pack' || classification.material === 'membership' ? '' : /\/m\//.test(product.noteUrl) ? '・複数記事のセット' : '・単品';
  return { audience: ALL_DIVISIONS.has(id) ? '技術士｜総合技術監理部門を除く各部門' : materialAudience(...qualifications), form: `${form}${unit}` };
}
