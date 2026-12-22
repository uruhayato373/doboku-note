/**
 * pe-study-offers.ts — 技術士 建設部門の教材（必須I・選択科目・年度のセット・パック）を、収録記事の単位で重なりを数えて選ぶ（DN-1438）。
 *
 * マガジンと年度のセットは同じ記事を収録するので、商品 id の単位（study-selection.ts）では重なりが見えない。
 * parts は収録記事のパス。推奨は 1 件、比較は 1 件まで。値段はここに持たず、販売先で確かめてもらう。
 */
import type { Offer } from '@/lib/study-selection';

type ProductRow = { id: string; includes?: readonly string[]; members?: readonly string[] };
export type PeRange = 'all' | 'r08' | 'r07' | 'elective' | 'required';

/** 商品の収録記事。セットの中身（includes）もほどき、重複は 1 つにする。記事が 1 本も無ければ構成の誤りとして止める */
export function articlesOf(rows: ReadonlyMap<string, ProductRow>, id: string, path: string[] = []): string[] {
  const item = rows.get(id);
  if (!item || path.includes(id)) throw new Error('教材の構成を確認してください ' + [...path, id].join(' / '));
  const articles = [...new Set([...(item.members ?? []), ...(item.includes ?? []).flatMap((child) => articlesOf(rows, child, [...path, id]))])];
  if (!articles.length) throw new Error('収録記事が 0 本の教材です ' + id);
  return articles;
}

export interface PeChoice {
  readonly offer: Offer;
  /** 購入済みの教材と重なる記事の数 */
  readonly overlap: number;
  /** 選んだ範囲のうち、この教材を買っても足りない記事の数 */
  readonly missing: number;
}
export interface PeSelection {
  /** 選んだ範囲のうち、まだ持っていない記事の数（0 なら購入不要） */
  readonly needed: number;
  readonly recommended: PeChoice | null;
  readonly alternative: PeChoice | null;
}

/**
 * 推奨: 足りない記事をすべて収録する教材のうち、購入済みとの重なりが最も少ないもの（同数なら収録の少ないもの）。
 * 比較: 推奨より収録の少ない別の選び方。足りない分を全部まかなえるもの、無ければ重なりなしで一部だけ足せるもの（並び順が先のもの）。
 */
export function choosePeOffers(offers: readonly Offer[], wanted: readonly string[], bought: readonly string[]): PeSelection {
  const owned = new Set(offers.filter((o) => bought.includes(o.id)).flatMap((o) => o.parts));
  const needed = wanted.filter((a) => !owned.has(a));
  if (!needed.length) return { needed: 0, recommended: null, alternative: null };
  const choices = offers.filter((o) => !bought.includes(o.id)).map((offer): PeChoice => {
    const has = new Set(offer.parts);
    return { offer, overlap: offer.parts.filter((a) => owned.has(a)).length, missing: needed.filter((a) => !has.has(a)).length };
  });
  const size = (c: PeChoice) => c.offer.parts.length;
  const full = choices.filter((c) => c.missing === 0);
  const recommended = [...full].sort((a, b) => a.overlap - b.overlap || size(a) - size(b))[0] ?? null;
  if (!recommended) return { needed: needed.length, recommended: null, alternative: null };
  const smaller = (c: PeChoice) => c !== recommended && size(c) < size(recommended);
  const alternative = full.filter(smaller).sort((a, b) => size(a) - size(b))[0]
    ?? choices.filter((c) => smaller(c) && c.overlap === 0 && c.missing < needed.length).sort((a, b) => size(a) - size(b))[0]
    ?? null;
  return { needed: needed.length, recommended, alternative };
}

/** 範囲ごとに要る記事。electives は選択科目のマガジン、required は必須科目I のマガジンの収録 */
export function articlesInRange(range: PeRange, required: readonly string[], elective: readonly string[], sets: Readonly<Partial<Record<'r07' | 'r08', readonly string[]>>>): readonly string[] {
  if (range === 'required') return required;
  if (range === 'elective') return elective;
  if (range === 'r07' || range === 'r08') return sets[range] ?? [];
  return [...new Set([...required, ...elective])];
}
