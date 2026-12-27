import data from '../../config/material-samples.json';
import { getPublicDocPath } from './content-routes';

type SampleKind = 'choice' | 'written' | 'oral' | 'revision' | 'figure';
export interface MaterialSample {
  readonly match: string;
  readonly doc: string;
  readonly hash?: string;
  readonly kind: SampleKind;
  readonly label: string;
  /** same=商品と同じ範囲の問題・解説 / example=商品には入っていない練習例 */
  readonly fit: 'same' | 'example';
  /** 記事に置いた無料の練習（src/lib/practice-samples.ts） */
  readonly sample?: string;
}

const RULES = (data.rules as MaterialSample[]).map((rule) => ({ rule, pattern: new RegExp(rule.match) }));

/** 商品の無料の見本（config/material-samples.json の最初に当たった行）。無ければ null */
export const materialSample = (productId: string): MaterialSample | null => RULES.find(({ pattern }) => pattern.test(productId))?.rule ?? null;

/** ページ内の行き先。無料の練習は部品の枠へ、それ以外は見出しへ */
export const sampleHash = (sample: MaterialSample): string => (sample.sample ? `#practice-${sample.sample}` : sample.hash ? `#${sample.hash}` : '');

const SAMPLE_KIND_LABEL: Record<SampleKind, string> = {
  choice: '問題と解説', written: '書く練習', oral: '話す練習', revision: '直す前・直した後', figure: '図解',
};

export interface SampleGroup {
  readonly href: string;
  readonly label: string;
  readonly kind: string;
  readonly fit: MaterialSample['fit'];
  /** この見本で形を確かめられる教材 */
  readonly products: readonly string[];
}

/** 資格の教材を、試せる見本ごとにまとめる（/links の開閉一覧）。見本の無い商品は入れない */
export function sampleGroups(products: readonly { id: string; title: string }[]): SampleGroup[] {
  const groups = new Map<string, Omit<SampleGroup, 'products'> & { products: string[] }>();
  for (const { id, title } of products) {
    const sample = materialSample(id);
    if (!sample) continue;
    const href = getPublicDocPath(sample.doc) + sampleHash(sample);
    const key = `${href}|${sample.label}`;
    const group = groups.get(key) ?? { href, label: sample.label, kind: SAMPLE_KIND_LABEL[sample.kind], fit: sample.fit, products: [] };
    group.products.push(title);
    groups.set(key, group);
  }
  return [...groups.values()];
}
