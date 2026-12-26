/**
 * after-purchase.ts — 購入した人向けの学習順・対応する無料解説・訂正の確認状況（L8）。有料の本文と購入者の情報は持たない。
 * 訂正は原典との照合を記録するまで「未照合」とし、「訂正なし」と書かない。照合したら state と確認日をここに書く。
 */
import { examYearLabel } from './exam-year.mjs';

export interface AfterPurchaseItem {
  readonly productId: string;
  /** 印刷物などから短く指すための節の id（/links#…） */
  readonly anchor: string;
  readonly title: string;
  readonly order: string;
  readonly correction: { readonly state: 'unverified' | 'none' | 'corrected'; readonly text: string };
  readonly chapters: ReadonlyArray<{ readonly label: string; readonly free: string; readonly doc: string; readonly next: string }>;
}

const UNVERIFIED = { state: 'unverified', text: '未照合です（訂正が無いことはまだ確認していません）。noteの記事の更新日と本文を確かめてください。' } as const;

export const AFTER_PURCHASE: readonly AfterPurchaseItem[] = [
  {
    productId: 'pe-construction-required-magazine',
    anchor: 'after-pe',
    title: '技術士 建設部門 必須科目I 模範解答集',
    order: '問題文を読む → 自分で骨子を作る → 答案例と比べる → 直した骨子で別の年度を解く',
    correction: UNVERIFIED,
    chapters: ['r08', 'r07', 'r06', 'r05', 'r04', 'r03'].map((year, i, all) => ({
      label: examYearLabel(year),
      free: `${examYearLabel(year)}の問題文を読む`,
      doc: `pe-construction-${year}-required`,
      next: all[i + 1] ? `${examYearLabel(all[i + 1]!)}を同じ順番で解きます。` : '最初に解いた年度の骨子を書き直します。',
    })),
  },
  {
    productId: 'civil-1-experience-essay',
    anchor: 'after-civil1',
    title: '1級土木 施工経験記述 完成答案集（5管理）',
    order: '自分の工事の事実を書き出す → 管理テーマの答案例と比べる → 自分の事実に置き換える → 次のテーマへ',
    correction: UNVERIFIED,
    chapters: ['品質管理', '安全管理', '工程管理', '施工計画', '環境対策'].map((theme, i, all) => ({
      label: theme,
      free: '無料の書き方の解説を読む',
      doc: 'civil-construction-1-secondary-experience-writing-guide',
      next: i < all.length - 1 ? `同じ工事で${all[i + 1]}を書きます。` : '書いた5テーマを見ずに書き直します。',
    })),
  },
];
