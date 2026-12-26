/**
 * 解答速報ページの先頭に出す「公式の解答がいまどの状態か」を決める（純関数）。
 * 状態は確認した人が記事に書く。公式の発表を機械で推定しない。必要な項目が欠けた記事はビルドで止める。
 */
type AnswerState = 'unreleased' | 'preliminary' | 'confirmed' | 'corrected' | 'not-released';

export type AnswerStatusInput = {
  state: AnswerState;
  /** 公式ページを見て確かめた日（YYYY-MM-DD・日本時間） */
  checkedOn: string;
  /** 公式の解答を載せるページ */
  official: { href: string; label: string };
  /** 状態の補足（公表の予定・掲載日・訂正の内容）。corrected では訂正の内容を必ず書く */
  detail: string;
  /** 答え合わせ・自己採点へ進む先（このページの見出しか、サイトのページ） */
  jumps: { href: string; label: string }[];
};

/** heading＝画面に出す状態。answers＝このページの正答をどう読むか */
const ANSWER_STATES: Record<AnswerState, { heading: string; answers: string }> = {
  unreleased: { heading: '公式の正解はまだ発表されていません', answers: '自己採点は目安です。正解が発表されたら、必ず公式と照らし直してください。' },
  preliminary: { heading: '公式の正解の前の速報です', answers: 'このページの答えは当サイトが作ったもので、公式の正解ではありません。発表されたら差し替えます。' },
  confirmed: { heading: '公式の正解が発表されています', answers: 'このページの正答は、公式の発表を書き写したものです。' },
  corrected: { heading: '公式の正解に訂正が出ています', answers: '訂正を反映した正答です。訂正の前に自己採点した方は、該当する問題を数え直してください。' },
  'not-released': { heading: '公式の解答は公表されません', answers: '解答例は当サイトが作った参考答案で、公式の解答ではありません。' },
};

export function answerStatus(input: AnswerStatusInput) {
  const state = ANSWER_STATES[input.state];
  if (!state) throw new Error(`AnswerStatus: 知らない状態 ${String(input.state)}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.checkedOn) || Number.isNaN(Date.parse(input.checkedOn))) throw new Error('AnswerStatus: checkedOn は YYYY-MM-DD');
  if (!/^https:\/\//.test(input.official?.href ?? '') || !input.official.label) throw new Error('AnswerStatus: 公式ページの https の URL と名前が要る');
  if (!input.detail?.trim()) throw new Error('AnswerStatus: detail（公表の予定・掲載日・訂正の内容）が要る');
  if (!input.jumps?.length || input.jumps.some((j) => !/^[#/]/.test(j.href) || !j.label)) throw new Error('AnswerStatus: このページかサイト内への移動先が 1 つ以上要る');
  const [year, month, day] = input.checkedOn.split('-').map(Number);
  return { ...state, checkedLabel: `${year}年${month}月${day}日に確認` };
}
