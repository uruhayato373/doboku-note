/**
 * pe-study-offers.ts — 技術士 建設部門の教材（必須I・選択科目・年度のセット・パック・単品）を、収録記事の単位で重なりを数えて選ぶ（DN-1438）。
 *
 * マガジンと年度のセットは同じ記事を収録するので、商品 id の単位（study-selection.ts）では重なりが見えない。
 * parts は収録記事の note キー。推奨は 1 案、比較は 1 案まで。値段はここに持たず、販売先で確かめてもらう。
 */
import { examYearLabel } from '@/lib/exam-year.mjs';
import type { Offer } from '@/lib/study-selection';

type ProductRow = { id: string; includes?: readonly string[]; members?: readonly string[] };

/** 収録記事 1 本。年度・種類・区分は題名から読めたものだけ入る（scripts/lib/pe-study-articles.mjs）。読めなければ null */
export interface PeArticle {
  readonly id: string;
  readonly year: string | null;
  readonly kind: 'past' | 'yosou' | null;
  /** 練習帳（kind: workbook）は年度の解答ではない。isAnswer で除いてから渡す */
  readonly section: 'I' | 'II-1' | 'II-2' | 'III' | null;
  readonly theme?: string;
}

/** 不足・重なりの計算に入れる記事か。練習帳は特典なので「足りない解答」に数えない */
export const isAnswer = (row: { kind: string | null }) => row.kind !== 'workbook';

export type PeRange = 'all' | 'r08' | 'r07' | 'elective' | 'required';
/** both: 本試験と予想の両方 / past: 本試験の過去問だけ / r09: 令和9年度の予想だけ */
export type PeKind = 'both' | 'past' | 'r09';

/** 推奨に単品を並べる上限。これより多いならセットを先に見せ、単品は比較に回す */
const SINGLES_RECOMMENDED = 4;
const SINGLES_COMPARED = 9;

/** 商品の収録記事。セットの中身（includes）もほどき、重複は 1 つにする。記事が 1 本も無ければ構成の誤りとして止める */
export function articlesOf(rows: ReadonlyMap<string, ProductRow>, id: string, path: string[] = []): string[] {
  const item = rows.get(id);
  if (!item || path.includes(id)) throw new Error('教材の構成を確認してください ' + [...path, id].join(' / '));
  const articles = [...new Set([...(item.members ?? []), ...(item.includes ?? []).flatMap((child) => articlesOf(rows, child, [...path, id]))])];
  if (!articles.length) throw new Error('収録記事が 0 本の教材です ' + id);
  return articles;
}

/** 選んだ範囲で要る記事。年度や種類を読めない記事は、絞り込んだ範囲には入れない（全範囲にだけ入る） */
export function wantedArticles(range: PeRange, kind: PeKind, required: readonly PeArticle[], elective: readonly PeArticle[]): PeArticle[] {
  const pool = range === 'required' ? required : range === 'elective' ? elective : [...required, ...elective];
  if (range === 'r07' || range === 'r08') return pool.filter((a) => a.kind === 'past' && a.year === range);
  if (kind === 'past') return pool.filter((a) => a.kind === 'past');
  if (kind === 'r09') return pool.filter((a) => a.kind === 'yosou' && a.year === 'r09');
  return [...pool];
}

export interface PePlan {
  readonly offers: readonly Offer[];
  /** 単品で足す記事の note キー */
  readonly singles: readonly string[];
  /** もう一度買うことになる記事の数（購入済みとの重なりと、教材どうしの重なり） */
  readonly overlap: number;
  /** 選んだ範囲に入らない、まだ持っていない記事の数 */
  readonly extra: number;
  /** 選んだ範囲のうち、この案を買っても足りない記事の数 */
  readonly missing: number;
}
export interface PeSelection {
  /** 選んだ範囲のうち、まだ持っていない記事の数（0 なら購入不要） */
  readonly needed: number;
  readonly recommended: PePlan | null;
  readonly alternative: PePlan | null;
}

/**
 * 推奨: 足りない記事がすべてそろう案のうち、重なり → 範囲外の記事 → 買う点数 → 収録数の少ない順で 1 つ。
 * 比較: 推奨より重なり・範囲外・収録のどれかが少ない、そろう案。無ければ、重なりなしで一部だけ足せる小さい教材。
 * singles は単品で買える記事。offers に無い商品や販売していない記事は案に出てこない。
 */
export function choosePeOffers(offers: readonly Offer[], wanted: readonly string[], boughtOffers: readonly string[], boughtArticles: readonly string[] = [], singles: ReadonlySet<string> = new Set()): PeSelection {
  const owned = new Set([...boughtArticles, ...offers.filter((o) => boughtOffers.includes(o.id)).flatMap((o) => o.parts)]);
  const range = new Set(wanted);
  const needed = [...range].filter((a) => !owned.has(a));
  if (!needed.length) return { needed: 0, recommended: null, alternative: null };
  const rest = offers.filter((o) => !boughtOffers.includes(o.id));

  const planOf = (picked: readonly Offer[], single: readonly string[]): PePlan => {
    const all = [...picked.flatMap((o) => o.parts), ...single];
    const unique = new Set(all);
    const held = [...unique].filter((a) => owned.has(a)).length;
    return {
      offers: picked, singles: single, overlap: all.length - unique.size + held,
      extra: [...unique].filter((a) => !owned.has(a) && !range.has(a)).length,
      missing: needed.filter((a) => !unique.has(a)).length,
    };
  };
  const bundles = [...rest.map((o) => [o]), ...rest.flatMap((a, i) => rest.slice(i + 1).map((b) => [a, b]))];
  // 教材で足りない分が少なければ、残りを単品で埋める案も並べる（教材なし＝単品だけの案を含む）
  const full = [[], ...bundles].flatMap((picked: Offer[]) => {
    const has = new Set(picked.flatMap((o) => o.parts));
    const lack = needed.filter((a) => !has.has(a));
    if (lack.length > SINGLES_COMPARED || !lack.every((a) => singles.has(a))) return [];
    return [planOf(picked, lack)];
  });
  const count = (p: PePlan) => p.offers.length + p.singles.length;
  const size = (p: PePlan) => p.singles.length + p.offers.reduce((n, o) => n + o.parts.length, 0);
  const order = (a: PePlan, b: PePlan) => a.overlap - b.overlap || a.extra - b.extra || count(a) - count(b) || size(a) - size(b);
  const recommended = full.filter((p) => p.singles.length <= SINGLES_RECOMMENDED).sort(order)[0]
    ?? [...full].sort(order)[0] ?? null;
  if (!recommended) return { needed: needed.length, recommended: null, alternative: null };
  const lighter = (p: PePlan) => p !== recommended && (p.overlap < recommended.overlap || p.extra < recommended.extra || size(p) < size(recommended));
  const alternative = full.filter(lighter).sort(order)[0]
    ?? rest.map((o) => planOf([o], [])).filter((p) => p.overlap === 0 && p.missing < needed.length && size(p) < size(recommended)).sort((a, b) => size(a) - size(b))[0]
    ?? null;
  return { needed: needed.length, recommended, alternative };
}

/** 年度の表示。r08 → 令和8年度 */
export const peYearLabel = (year: string | null) => (year ? examYearLabel(year) : '年度を確認');

/** 記事の短い名前。例: 令和8年度 II-1 / 令和9年度予想 必須I ①インフラマネジメントへの戦略的転換 */
export function peArticleLabel(a: PeArticle): string {
  const section = a.section === 'I' ? '必須I' : a.section ?? '区分をnoteで確認';
  return `${peYearLabel(a.year)}${a.kind === 'yosou' ? '予想' : ''} ${section}${a.theme ? ` ${a.theme}` : ''}`;
}
