import { SITE_ORIGIN } from '../../../../../../scripts/lib/site-identity.mjs';
import Link from 'next/link';
import { DataTable, FilterBar, FilterChip, PanelCard, type DataTableColumn } from '@/components/admin';
import { PageHead } from '@/components/ui';
import { Stack } from '@/components/layout';
import { num } from '@/lib/format';
import { getCategoryLabel, getAllCategories } from '../../../../../../src/lib/categories';
import { getPerformance } from '@/lib/affiliate-performance';
import { selectPages } from '@/lib/select-affiliate-pages';
import LayoutReport from './layout-report';

export const dynamic = 'force-dynamic';

type Params = Record<string, string | string[] | undefined>;
const sorts = { impressions: '表示', sessions: 'セッション', clicks: 'クリック', ctr: 'CTR', conversions: 'A8発生' };
const filters = { '': 'すべて', 'no-click': '表示あり・クリックなし', clicked: 'クリックあり',
  converted: 'A8発生あり', career: 'キャリア', 'impression-zero': '訪問あり・表示なし', unobserved: '観測行なし' };
const rate = (r: number | null) => r == null ? '—' : (r * 100).toFixed(3) + '%';

export default async function AffiliatePagesPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const param = (k: string) => typeof params[k] === 'string' ? params[k] : '';
  if (param('view') === 'layout' || param('kind') || param('agency') || param('filter') === 'inline-zero') {
    return <LayoutReport searchParams={Promise.resolve({kind:param('kind'), category:param('category'), filter:param('filter'), agency:param('agency'), page:param('page')})} />;
  }
  const data = getPerformance(param('stamp'));
  const filter = Object.hasOwn(filters, param('filter')) ? param('filter') : '';
  const sort = Object.hasOwn(sorts, param('sort')) ? param('sort') : 'impressions';
  const query = param('q').trim();
  const opts = { filter, sort, category: param('category'), q: query.startsWith(SITE_ORIGIN + '/') ? query.slice(SITE_ORIGIN.length).split(/[?#]/)[0] : query };
  const list = selectPages(data.pages, opts);
  const size = 50;
  const last = Math.max(1, Math.ceil(list.length / size));
  const page = Math.min(last, Math.max(1, Math.floor(Number(param('page')) || 1)));
  const href = (changes: Record<string, string>) => {
    const search = new URLSearchParams({ ...opts, stamp: param('stamp'), ...changes });
    for (const [k,v] of [...search]) if (!v) search.delete(k);
    return '/affiliate/pages?' + search;
  };
  const sum = (key: 'impressions'|'clicks'|'conversions') => list.reduce((n, p) => n + (p[key] ?? 0), 0);
  const shown = sum('impressions'), clicked = sum('clicks');
  const showCount = (n: number) => data.complete || n > 0 ? num(n) : '—';
  const observed = list.some(p => p.impressions != null || p.clicks != null);
  const percent = data.complete && shown ? clicked / shown : null;
  const columns: DataTableColumn[] = ['記事・広告の内訳','訪問','可視表示','クリック','CTR','A8 発生','確定','確定報酬'].map((label,i) =>
    ({ key: ['title','sessions','impressions','clicks','ctr','conversions','approved','yen'][i], label, num: i > 0, wrap: i === 0, sortable: false }));
  const rows = list.slice((page-1)*size, page*size).map(p => ({
    id: p.path,
    values: { title:p.title, sessions:p.sessions, impressions:p.impressions, clicks:p.clicks, ctr:rate(p.ctr), conversions:p.conversions,
      approved:p.sale?.approved ?? null, yen:p.sale?.yen == null ? null : num(p.sale.yen)+'円' },
    cells: {
      title: <div className="space-y-1">
        <a className="underline" href={SITE_ORIGIN+p.path} target="_blank" rel="noreferrer">{p.title}</a>
        {p.title !== p.path && <div className="break-all text-xs text-muted-foreground">{p.path}</div>}
        {p.slots.length > 0 && <details><summary className="cursor-pointer text-xs">配置・案件別の実績（{p.slots.length}）</summary>
          {p.slots.map(([key,c]) => <div key={key} className="text-xs">{key}　{showCount(c.impressions)} 表示 ／ {showCount(c.clicks)} クリック</div>)}</details>}
        {p.sale && <div className="text-xs">取消 {p.sale.cancelled} 件 ／ 未確定等 {p.sale.count-p.sale.cancelled-p.sale.approved} 件</div>}
      </div>
    }
  }));
  return <Stack gap="lg">
    <PageHead title="ページ別の広告" sub={data.period ? 'GA4　'+data.period.startDate+' 〜 '+data.period.endDate+'　全ASPの広告表示・クリックと、A8転職案件の成果' : 'GA4 未取得'} />
    <FilterBar><FilterChip active href="/affiliate/pages">記事別実績</FilterChip><FilterChip active={false} href="/affiliate/pages?view=layout">配置・素材の確認</FilterChip></FilterBar>
    <PanelCard title="記事を絞り込む">
      <Stack gap="sm">
        <form key={href({})} action="/affiliate/pages" className="flex flex-wrap items-center gap-2 text-sm">
          <input type="hidden" name="filter" value={filter} />
          <select className="min-w-0 max-w-full rounded-md border bg-background px-2 py-1 dark:border-input" name="stamp" aria-label="集計期間" defaultValue={param('stamp')}><option value="">最新の期間</option>
            {data.periods.map(r => <option key={r.stamp} value={r.stamp}>{r.start} 〜 {r.end}（{r.collected} 取得）</option>)}</select>
          <select className="min-w-0 max-w-full rounded-md border bg-background px-2 py-1 dark:border-input" name="category" aria-label="カテゴリ" defaultValue={opts.category}><option value="">全カテゴリ</option>
            {getAllCategories().map(c => <option key={c.slug} value={c.slug}>{getCategoryLabel(c.slug)}</option>)}</select>
          <input className="min-w-0 max-w-full rounded-md border bg-background px-2 py-1 dark:border-input" name="q" aria-label="記事名・URL" placeholder="記事名・URL" defaultValue={opts.q} />
          <select className="min-w-0 max-w-full rounded-md border bg-background px-2 py-1 dark:border-input" name="sort" aria-label="並び順" defaultValue={sort}>{Object.entries(sorts).map(([k,v]) => <option key={k} value={k}>{v}の多い順</option>)}</select>
          <button type="submit" className="rounded-md bg-primary px-3 py-1 text-primary-foreground">表示する</button>
          <Link href="/affiliate/pages" className="underline">解除</Link>
        </form>
        <FilterBar>{Object.entries(filters).map(([key,label]) => <FilterChip key={key} active={filter===key} href={href({filter:key})}>{label}</FilterChip>)}</FilterBar>
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm tabular-nums">
          <span>{num(list.length)} ページ</span>
          {observed ? <><span>{showCount(shown)} 表示</span><span>{showCount(clicked)} クリック</span>
            <span>CTR {rate(percent)}</span></> : <span>広告の観測行なし</span>}
          <span>A8 帰属確認 {sum('conversions') || '—'} 件</span>
        </div>
        {data.stamp && data.stamp.slice(0,10) < '2026-12-18' && <p>旧計測のため、サイト内移動後のイベントが最初のページに含まれることがあります。</p>}
        {!data.complete && <p>GA4 が未取得または不完全です。欠測を含むためCTRは表示しません。</p>}
      </Stack>
    </PanelCard>
    <PanelCard title="成果の取得状況">
      <p className="text-sm">A8　{data.a8.available && data.a8.collected ? data.a8.collected+' 取得' : '未取得'}{data.a8.partial && '（一部のみ）'}
        {(data.a8.provisional || data.a8.partial || data.a8.failed) && ' ／ 成果は暫定'}
        {data.a8.failed && ' ／ '+data.a8.last+' の週次取得に失敗。再認証後も次回取得まで反映されません。'}</p>
      <p className="text-xs text-muted-foreground">訪問は同じ期間のセッション数です。A8の成果は期間内にクリックされた自サイトの転職案件のみ。発生は取消を含み、確定報酬は最新の明細によります。送客元不明 {data.unknown.count || (data.a8.available && !data.a8.provisional && !data.a8.partial && !data.a8.failed ? 0 : '—')} 件は記事に配分しません。— は該当する記録なし・未取得。過去の配置も集計します。</p>
      <details className="text-sm"><summary className="cursor-pointer">もしも　{data.promos.length ? data.promoPeriod.from+' 〜 '+data.promoPeriod.to+'（'+data.promoDate+' 取得）' : '未取得'}　案件別のみ</summary>
        <p>最新月のサイト別集計です。記事ごとの数字には含みません。</p>
        {data.promos.map(p => <p key={p.programId}>{p.programName}　{num(p.clicks)} クリック ／ 発生 {p.conversions} ／ 確定 {p.approved} ／ {num(p.revenueYen)}円</p>)}
      </details>
    </PanelCard>
    {list.length ? <DataTable columns={columns} rows={rows} pageSize={size}/> :
      <p>条件に合う記録がありません。期間や絞り込みを変えてください。</p>}
    <nav aria-label="ページ送り" className="flex gap-4">{page>1 && <Link href={href({page:String(page-1)})}>前へ</Link>}{page} / {last}{page<last && <Link href={href({page:String(page+1)})}>次へ</Link>}</nav>
  </Stack>;
}
