import type { NavView, SidebarGroupView, SidebarItem } from '@/lib/domains';

type Query = { get(name: string): string | null };

/** 画面が今の URL に当たるときの一致の長さ（当たらなければ 0）。query の値が空文字のキーは「そのクエリが無いこと」。 */
function matchLength(pathname: string, params: Query, tab: NavView): number {
  const paths = [tab.match, ...(tab.matchAlso ?? [])].filter((m) => pathname === m || pathname.startsWith(`${m}/`));
  if (!paths.length) return 0;
  if (!Object.entries(tab.query ?? {}).every(([k, v]) => (v === '' ? !params.get(k) : params.get(k) === v))) return 0;
  return Math.max(...paths.map((m) => m.length));
}

/** 今の URL に当たるメニューの項目とタブ。複数当たれば最も長く一致した画面。左メニューとタブの両方がこれを使う。 */
export function findActive(groups: SidebarGroupView[], pathname: string, params: Query): { item: SidebarItem; tab: NavView } | null {
  let best: { item: SidebarItem; tab: NavView; length: number } | null = null;
  for (const item of groups.flatMap((g) => g.items)) {
    for (const tab of item.tabs) {
      const length = matchLength(pathname, params, tab);
      if (length > (best?.length ?? 0)) best = { item, tab, length };
    }
  }
  return best;
}
