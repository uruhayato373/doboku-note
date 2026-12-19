type Row = {
  sessions: number | null; path: string; title: string; career: boolean; category: string;
  impressions: number | null; clicks: number | null; conversions: number | null; ctr: number | null;
};
type Options = { filter: string; category: string; sort: string; q: string };
function metric(p: Row, sort: string): number | null {
  switch (sort) {
    case 'sessions': return p.sessions;
    case 'clicks': return p.clicks;
    case 'conversions': return p.conversions;
    case 'ctr': return p.ctr;
    default: return p.impressions;
  }
}
function matchesFilter(p: Row, filter: string): boolean {
  switch (filter) {
    case 'unobserved': return p.impressions === null && p.clicks === null;
    case 'impression-zero': return p.impressions === 0;
    case 'no-click': return p.impressions !== null && p.impressions > 0 && p.clicks === 0;
    case 'clicked': return p.clicks !== null && p.clicks > 0;
    case 'converted': return p.conversions !== null && p.conversions > 0;
    case 'career': return p.career;
    default: return true;
  }
}
export function selectPages<T extends Row>(pages: readonly T[], opts: Options): T[] {
  const q = opts.q.trim().toLowerCase();
  const rows = pages.filter((p) =>
    matchesFilter(p, opts.filter) &&
    (opts.category === '' || p.category === opts.category) &&
    (q === '' || p.path.toLowerCase().includes(q) || p.title.toLowerCase().includes(q)),
  );
  return rows.sort((a, b) => {
    const x = metric(a, opts.sort);
    const y = metric(b, opts.sort);
    if (x === null || y === null) {
      if (x !== y) return x === null ? 1 : -1;
    } else if (x !== y) {
      return y - x;
    }
    return a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
  });
}
