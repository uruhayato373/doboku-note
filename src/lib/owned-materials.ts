/**
 * owned-materials.ts — 総監・1級/2級土木の「手持ちの教材で足りるか」の判定（H1）。技術士建設の pe-study-offers と同じく、
 * 商品 id ではなく収録の単位で重なりを数える。収録が分からない教材を持っているときは、足りる・足りないを言い切らない。
 */
import { choosePeOffers, type PePlan } from '@/lib/pe-study-offers';
import type { Offer } from '@/lib/study-selection';

export type ProductRow = { id: string; tier?: string | null; includes?: readonly string[]; members?: readonly string[] };

/** 収録の単位。セットや束なのに中身の記録が無ければ null（収録が不明）。単品はその商品自体が 1 単位 */
export function unitsOf(rows: ReadonlyMap<string, ProductRow>, id: string, path: string[] = []): string[] | null {
  const item = rows.get(id);
  if (!item || path.includes(id)) throw new Error('教材の構成を確認してください ' + [...path, id].join(' / '));
  const members = item.members ?? [];
  const children = (item.includes ?? []).map((child) => unitsOf(rows, child, [...path, id]));
  if (children.some((c) => c === null)) return null;
  if (!members.length && !children.length) return item.tier === 'magazine' || item.tier === 'pack' ? null : [id];
  return [...new Set([...members, ...children.flatMap((c) => c ?? [])])];
}

export interface OwnedResult {
  /** unknown: 収録の分からない手持ちがある / enough: 追加の購入は不要 / buy: 足せる案がある / none: 販売中の教材ではそろわない */
  readonly status: 'unknown' | 'enough' | 'buy' | 'none';
  readonly needed: number;
  /** 欲しい範囲のうち、手持ちに入っている単位の数 */
  readonly held: number;
  readonly plan: PePlan | null;
}

export function judgeOwned(offers: readonly Offer[], wanted: readonly string[], owned: readonly string[], unknownOwned: boolean): OwnedResult {
  const have = new Set(owned);
  const range = [...new Set(wanted)];
  const needed = range.filter((u) => !have.has(u));
  const base = { needed: needed.length, held: range.length - needed.length };
  if (!needed.length && range.length) return { ...base, status: 'enough', plan: null };
  // 持っていないと確定できる分だけでは案を出さない。重なりが分からないため
  if (unknownOwned) return { ...base, status: 'unknown', plan: null };
  if (!range.length) return { ...base, status: 'none', plan: null };
  const plan = choosePeOffers(offers, range, [], owned).recommended ?? greedy(offers, needed, have);
  return { ...base, status: plan ? 'buy' : 'none', plan };
}

/** 2 点以内でそろわない広い範囲だけ使う。足りない単位が多く、重なりが少ない教材から足していく */
function greedy(offers: readonly Offer[], needed: readonly string[], have: ReadonlySet<string>): PePlan | null {
  const left = new Set(needed);
  const picked: Offer[] = [];
  while (left.size) {
    const gain = (o: Offer) => o.parts.filter((u) => left.has(u)).length;
    const best = offers.filter((o) => !picked.includes(o) && gain(o) > 0)
      .sort((a, b) => gain(b) - gain(a) || a.parts.length - b.parts.length)[0];
    if (!best) break;
    picked.push(best);
    for (const u of best.parts) left.delete(u);
  }
  if (!picked.length) return null;
  const all = picked.flatMap((o) => o.parts);
  const unique = [...new Set(all)];
  return {
    offers: picked, singles: [],
    overlap: all.length - unique.length + unique.filter((u) => have.has(u)).length,
    extra: unique.filter((u) => !have.has(u) && !needed.includes(u)).length,
    missing: left.size,
  };
}

/**
 * Kindle の本が持つ収録の単位。本の仕様の原稿パス（spec.json の sources）が note の収録と同じ記事のものだけを数える。
 * 1 本も一致しない本（サイトの過去問から作った本など）は、重なりが台帳で確かめられないので null。
 */
export function sharedSources(sources: readonly string[], noteUnits: ReadonlySet<string>): string[] | null {
  const found = sources.filter((path) => noteUnits.has(path));
  return found.length ? [...new Set(found)] : null;
}

/**
 * ココナラの PDF が、台帳の notePriceBasis（note で同じ中身を買う方法）で指す note 教材。
 * 「each:」は出品の中で内訳を選ぶ形なので、どれを持っているか分からず空で返す。
 */
export function basisIds(basis: string): string[] {
  if (basis.startsWith('each:')) return [];
  return (basis.split('|')[0] ?? '').split('+').map((id) => id.trim()).filter(Boolean);
}
