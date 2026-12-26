/** 解答速報の「採点のあとにどうするか」。選ぶのは本人で、点数は受け取らない（純関数） */
export type NextLink = { label: string; href: string };

export type ResultNextInput = {
  /** 端末に残す復習リストの名前。年度を入れる（翌年度の記事と混ぜない） */
  id: string;
  /** 次に進む */
  forward: NextLink[];
  /** 苦手を復習（1 つずつリストに入れられる） */
  review: NextLink[];
  /** 結果を待つ */
  wait: NextLink[];
};

export const reviewKey = (id: string) => `dn-result-review:${id}`;

export function checkResultNext(input: ResultNextInput): ResultNextInput {
  if (!/^[a-z0-9-]+-r\d{2}$/.test(input.id)) throw new Error(`ResultNext: id は「資格-r08」の形で年度を入れる（${String(input.id)}）`);
  for (const key of ['forward', 'review', 'wait'] as const) {
    if (!input[key]?.length || input[key].some((l) => !l.label || !/^[#/]/.test(l.href))) throw new Error(`ResultNext: ${key} にこのページかサイト内の行き先が要る`);
  }
  if (new Set(input.review.map((l) => l.href)).size !== input.review.length) throw new Error('ResultNext: review の行き先が重なっている');
  return input;
}

/** 保存した復習リスト。壊れた値・記事から消えた行き先・重なりは捨てる */
export function parseReview(raw: string | null, review: readonly NextLink[]): string[] {
  try {
    const value: unknown = JSON.parse(raw ?? '[]');
    if (!Array.isArray(value)) return [];
    return review.map((l) => l.href).filter((href) => value.includes(href));
  } catch {
    return [];
  }
}

/** 発表日を過ぎたか。日付が決まっていなければ false（「過ぎた」と言わない） */
export const isAfterResult = (today: string, resultDate: string | null): boolean => resultDate !== null && today > resultDate;
