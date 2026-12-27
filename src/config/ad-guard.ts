/**
 * 広告で分けない区間の一覧。区間の要素に class `ad-guard-<名前>` を付ける。
 *  - 手動の枠（AdSlot）は区間の中に置かない（tests/ad-guard.test.mjs と e2e/ad-guard.spec.ts が止める）。
 *  - 自動広告（ページ内広告）は、AdSense の管理画面の「除外エリア」で運営者が外す。Google は除外エリアを ID・クラスの
 *    目印で覚えるので（support.google.com/adsense/answer/12626543）、名前を変えると除外が効かなくなる。
 *    変えるときは docs/operations/AdSense自動広告の除外エリア.md の手順で設定し直す。
 * 似た働きの google-anno-skip（文中の語をリンクにする注釈の除外）とは別物で、注釈の除外は自動広告を止めない。
 */
const AD_GUARD_ZONES = {
  header: 'ヘッダー',
  hero: 'トップの見出しと検索',
  search: '検索の入力と候補',
  exams: '資格の見出しからカード群まで',
  resume: '前回の続き',
  goals: '目的から選ぶ入口',
  questions: '問題番号の一覧',
  answer: '過去問の解答と解説',
  practice: '無料の練習（解答欄と見本）',
  quiz: '演習の問題・採点・結果',
  tool: '計算の入力と結果',
  next: '記事末の次の学習先',
  mail: 'メールの登録フォーム',
} as const;

export type AdGuardZone = keyof typeof AD_GUARD_ZONES;
export const adGuard = (zone: AdGuardZone): string => `ad-guard-${zone}`;
