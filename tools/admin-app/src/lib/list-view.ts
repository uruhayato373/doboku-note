/** 「一覧」の型（components/list-page.tsx）の切り替え。件数と最初に開く切り替えをここだけで決める。 */
export const ATTENTION = 'attention';

export type ListView = { id: string; label: string; note?: string };
export type CountedView = ListView & { count: number };

/**
 * 行ごとの所属（views）から切り替えを作る。
 * - 要対応を判定できる一覧は、0 件でも「要対応」を先頭に出し、最初に開く
 * - 0 件の切り替えは出さない（開いているものは出す）。「すべて」は末尾に付ける
 */
export function listViews(rows: { views: string[] }[], views: ListView[], hasAttention: boolean, requested?: string): { shown: CountedView[]; current: CountedView } {
  const all: CountedView[] = [
    ...(hasAttention ? [{ id: ATTENTION, label: '要対応' }] : []),
    ...views,
  ].map((v) => ({ ...v, count: rows.filter((r) => r.views.includes(v.id)).length }));
  all.push({ id: 'all', label: 'すべて', count: rows.length });
  const current = all.find((v) => v.id === requested) ?? all.find((v) => v.id === ATTENTION || v.count > 0) ?? all[all.length - 1];
  return { shown: all.filter((v) => v.count > 0 || v.id === ATTENTION || v.id === current.id), current };
}
