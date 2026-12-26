/**
 * after-purchase.ts — 購入した人向けの学習順・対応する無料解説・訂正の確認状況（L8）。有料の本文と購入者の情報は持たない。
 * 訂正は原稿の変更の記録と配布PDF（npm run check-note-pdf-text -- --classify）を照合して書く。照合していない教材は state: 'unverified' とし、「訂正なし」と書かない。
 */
import { examYearLabel } from './exam-year.mjs';

export interface AfterPurchaseItem {
  readonly productId: string;
  /** 印刷物などから短く指すための節の id（/links#…） */
  readonly anchor: string;
  readonly title: string;
  readonly order: string;
  readonly correction: {
    readonly state: 'unverified' | 'none' | 'corrected';
    readonly text: string;
    /** 原稿の変更の記録と配布PDFを照合した日 */
    readonly checkedAt?: string;
    /** 訂正ごとの、直した日・場所・手元の版の確かめ方 */
    readonly records?: ReadonlyArray<{ readonly date: string; readonly where: string; readonly fixed: string; readonly check: string }>;
  };
  readonly chapters: ReadonlyArray<{ readonly label: string; readonly free: string; readonly doc: string; readonly next: string }>;
}

export const AFTER_PURCHASE: readonly AfterPurchaseItem[] = [
  {
    productId: 'pe-construction-required-magazine',
    anchor: 'after-pe',
    title: '技術士 建設部門 必須科目I 模範解答集',
    order: '問題文を読む → 自分で骨子を作る → 答案例と比べる → 直した骨子で別の年度を解く',
    correction: {
      state: 'corrected',
      checkedAt: '2026-12-26',
      text: '訂正があります。本文（noteの記事）は訂正済みです。下の場所について、お手元のPDFの版を確かめてください。',
      records: [
        {
          date: '2026-12-25', where: '令和8年度 予想4（カーボンニュートラル・GX）の解決策1',
          fixed: '道路法の改正の年と内容を、令和7年の改正に直しました。12月26日に配布PDFも差し替えています。',
          check: 'PDFに「令和7年道路法改正」とあれば新しい版です。「道路法改正（令和4年）」とあれば古い版なので、記事の添付から取り直してください。',
        },
        {
          date: '2026-12-08', where: '令和3〜7年度の見出し',
          fixed: '字数の目安と設問の表記、誤字を直しました。',
          check: '配布PDFの見出しに前の字数の目安が残る場合があります。字数の目安はnoteの記事の見出しを使ってください。',
        },
      ],
    },
    chapters: [8, 7, 6, 5, 4, 3].map((year) => ({
      label: examYearLabel(`r0${year}`),
      free: `${examYearLabel(`r0${year}`)}の問題文を読む`,
      doc: `pe-construction-r0${year}-required`,
      next: year > 3 ? `${examYearLabel(`r0${year - 1}`)}を同じ順番で解きます。` : '最初に解いた年度の骨子を書き直します。',
    })),
  },
  {
    productId: 'civil-1-experience-essay',
    anchor: 'after-civil1',
    title: '1級土木 施工経験記述 完成答案集（5管理）',
    order: '自分の工事の事実を書き出す → 管理テーマの答案例と比べる → 自分の事実に置き換える → 次のテーマへ',
    correction: {
      state: 'corrected',
      checkedAt: '2026-12-26',
      text: '訂正があります。本文（noteの記事）は訂正済みです。配布PDFには直す前の記述が残る版があります。',
      records: [
        {
          date: '2026-11-28', where: '品質管理の「もう一方の管理項目との組合せ早見表」',
          fixed: '2つの設問の管理項目の組合せは固定ではありません。令和6年度は安全管理と施工計画、令和7年度は品質管理と環境対策でした。',
          check: 'PDFに「固定で出題される（例: 品質×環境対策）」とあれば直す前の版です。この箇所はnoteの記事の記述を使ってください。',
        },
        {
          date: '2026-12-13', where: '5つの管理の自己点検の見出しと本文',
          fixed: '採点の中身を言い切る表現を、自己点検の言い方に直しました。採点基準は公表されていません。',
          check: 'PDFの「採点者が見るポイント」は、本文の「自己点検ポイント」と読み替えてください。',
        },
      ],
    },
    chapters: ['品質管理', '安全管理', '工程管理', '施工計画', '環境対策'].map((theme, i, all) => ({
      label: theme,
      free: '無料の書き方の解説を読む',
      doc: 'civil-construction-1-secondary-experience-writing-guide',
      next: i < all.length - 1 ? `同じ工事で${all[i + 1]}を書きます。` : '書いた5テーマを見ずに書き直します。',
    })),
  },
];
