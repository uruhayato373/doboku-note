export type Offer = { id: string; title: string; href: string; parts: string[] };

type Part = { id: string; includes?: readonly string[] };

// 入れ子のセットも収録単位にほどく。不明な構成や循環があるまま購入先を表示しない。
export function partsOf(rows: Map<string, Part>, id: string, path: string[] = []): string[] {
  const item = rows.get(id);
  if (!item || path.includes(id)) throw new Error('教材の構成を確認してください ' + [...path, id].join(' / '));
  if (!item.includes?.length) return [id];
  return [...new Set(item.includes.flatMap(child => partsOf(rows, child, [...path, id])))];
}

export function chooseStudyOffers(offers: Offer[], wanted: string[], bought: string[]) {
  const owned = new Set(offers.filter(o => bought.includes(o.id)).flatMap(o => o.parts));
  const needed = new Set(wanted.filter(id => !owned.has(id)));
  const available = offers.filter(o => o.parts.every(id => needed.has(id)));
  const selected: Offer[] = [];
  // 収録数の多いものから採用。すでに結果に含めた単品も後続から除く。
  for (const offer of available.sort((a, b) => b.parts.length - a.parts.length)) {
    if (!offer.parts.every(id => needed.has(id))) continue;
    selected.push(offer);
    for (const id of offer.parts) needed.delete(id);
  }
  return { selected, unavailable: [...needed] };
}

export function applicationOpen(now: number, start: number, end: number) {
  return now >= start && now < end + 1000; // examDayEndUtcMs は最終日の 23:59:59.000 JST
}

