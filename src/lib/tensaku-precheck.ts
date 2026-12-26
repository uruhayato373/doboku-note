/** 添削を申し込む前の点検の判定（O2）。単発と月額で確認項目と進み方が変わる。入力は受け取らず、選択だけを見る。 */
export type TensakuKind = 'single' | 'monthly';
export type TensakuTiming = 'normal' | 'rush' | 'late' | 'other';

const COMMON = [
  '設問の文を手元にそろえた',
  '答案は自分で書いた（経験していないことを足していない）',
  '具体性: 条件・対象・数値が読み取れる',
  '根拠: そう判断した理由を書いた',
  '因果: 課題と対策と結果がつながっている',
  '字数を解答欄や指定と比べた',
  '見てほしい範囲（設問や心配な点）を決めた',
  '氏名・会社名・工事名など、特定できる情報を消した',
];

export const checksFor = (kind: TensakuKind): string[] => [
  ...COMMON,
  kind === 'monthly' ? '月のうちに書き直して、もう一度出す時間がある' : '書き直した答案の確認は付かないことを理解した',
];

/** 受け付けの締めは本試験の4日前（src/lib/exam-dates.ts と同じ） */
export const TENSAKU_TIMINGS: ReadonlyArray<readonly [TensakuTiming, string]> = [
  ['normal', '出品の納期で間に合う'],
  ['rush', '納期より早く必要'],
  ['late', '本試験の4日前を過ぎている'],
  ['other', '対象の科目・級が無い'],
];

export type TensakuNext =
  | { readonly kind: 'full' | 'late' | 'rush' | 'other' }
  | { readonly kind: 'missing'; readonly missing: string[] }
  | { readonly kind: 'ready' };

/** 出品できない事情（受付停止・期限・対象外）を先に見て、次に提出物の不足を見る */
export function tensakuNext(input: { kind: TensakuKind; timing: TensakuTiming; open: boolean; done: readonly string[] }): TensakuNext {
  if (!input.open) return { kind: 'full' };
  if (input.timing !== 'normal') return { kind: input.timing };
  const missing = checksFor(input.kind).filter((c) => !input.done.includes(c));
  return missing.length ? { kind: 'missing', missing } : { kind: 'ready' };
}
