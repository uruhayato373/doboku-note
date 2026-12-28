import { SITE_ORIGIN } from '../../../../../../scripts/lib/site-identity.mjs';
import Link from 'next/link';
import { DataTable, DetailList, DetailSheet, DetailText, FilterBar, FilterChip, FilterSelect, StatRow, type UpTo5, type DataTableColumn } from '@/components/admin';
import { Notice } from '@/components/list-page';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PageHead } from '@/components/ui';
import { Stack } from '@/components/layout';
import { num } from '@/lib/format';
import { pageTitleOf } from '@/lib/page-titles';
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
  const size = 25;
  const last = Math.max(1, Math.ceil(list.length / size));
  const page = Math.min(last, Math.max(1, Math.floor(Number(param('page')) || 1)));
  const href = (changes: Record<string, string>) => {
    const search = new URLSearchParams({ ...opts, stamp: param('stamp'), ...changes });
    for (const [k,v] of [...search]) if (!v) search.delete(k);
    search.delete('page');
    if (changes.page) search.set('page', changes.page);
    return '/affiliate/pages?' + search;
  };
  const sum = (key: 'impressions'|'clicks'|'conversions') => list.reduce((n, p) => n + (p[key] ?? 0), 0);
  const shown = sum('impressions'), clicked = sum('clicks');
  const showCount = (n: number) => data.complete || n > 0 ? num(n) : '—';
  const observed = list.some(p => p.impressions != null || p.clicks != null);
  const percent = data.complete && shown ? clicked / shown : null;
  const columns: UpTo5<DataTableColumn> = [
    { key: 'title', label: '記事', wrap: true, sortable: false },
    { key: 'sessions', label: '訪問', num: true, sortable: false },
    { key: 'impressions', label: '表示', num: true, sortable: false },
    { key: 'clicks', label: 'クリック', num: true, sortable: false },
    { key: 'yen', label: '確定報酬', num: true, sortable: false },
  ];
  const titleOf = pageTitleOf();
  // 記事でないページ（資格の入口など）は題名が無いので呼び名を当てる
  const rows = list.slice((page-1)*size, page*size).map(p => ({ ...p, title: p.title === p.path ? titleOf(p.path) : p.title })).map(p => ({
    id: p.path,
    values: { title: p.title, sessions: p.sessions, impressions: p.impressions, clicks: p.clicks, yen: p.sale?.yen == null ? null : num(p.sale.yen) + '円' },
    cells: {
      title: (
        <DetailSheet trigger={p.title} title={p.title} description={p.path}>
          <DetailList
            items={[
              { label: 'ページ', value: <a href={SITE_ORIGIN + p.path} target="_blank" rel="noreferrer">開く</a> },
              { label: 'クリック率', value: rate(p.ctr) },
              { label: 'A8 発生', value: p.conversions },
              { label: 'A8 確定', value: p.sale?.approved },
              { label: '取消', value: p.sale?.cancelled },
              { label: '未確定など', value: p.sale ? p.sale.count - p.sale.cancelled - p.sale.approved : null },
            ]}
          />
          <DetailText title="配置・案件ごと" items={p.slots.map(([key, c]) => `${key}　表示 ${showCount(c.impressions)}・クリック ${showCount(c.clicks)}`)} />
        </DetailSheet>
      ),
    },
  }));
  const a8Stale = data.a8.provisional || data.a8.partial || data.a8.failed;
  return <>
    <PageHead title="ページ別の広告" sub={data.period ? data.period.startDate + ' 〜 ' + data.period.endDate : '計測の記録なし'} />
    <Stack>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <FilterBar className="mb-0!">
          <FilterChip active href="/affiliate/pages">記事ごとの実績</FilterChip>
          <FilterChip active={false} href="/affiliate/pages?view=layout">配置・素材の確認</FilterChip>
        </FilterBar>
        <FilterSelect label="期間" options={[{ label: '最新', href: href({ stamp: '' }), active: !param('stamp') }, ...data.periods.map(r => ({ label: `${r.start} 〜 ${r.end}`, href: href({ stamp: r.stamp }), active: r.stamp === param('stamp') }))]} />
        <FilterSelect label="カテゴリ" options={[{ label: '全カテゴリ', href: href({ category: '' }), active: !opts.category }, ...getAllCategories().map(c => ({ label: getCategoryLabel(c.slug), href: href({ category: c.slug }), active: opts.category === c.slug }))]} />
        <FilterSelect label="絞り込み" options={Object.entries(filters).map(([key, label]) => ({ label, href: href({ filter: key }), active: filter === key }))} />
        <FilterSelect label="並び" options={Object.entries(sorts).map(([k, v]) => ({ label: `${v}の多い順`, href: href({ sort: k }), active: sort === k }))} />
      </div>
      <form key={href({})} action="/affiliate/pages" className="flex max-w-md items-center gap-2">
        {Object.entries({ filter, sort, category: opts.category, stamp: param('stamp') }).map(([k, v]) => v ? <input key={k} type="hidden" name={k} value={v} /> : null)}
        <Input name="q" aria-label="記事名・URL" placeholder="記事名・URL で探す" defaultValue={opts.q} />
        <Button type="submit" variant="outline" size="sm">検索</Button>
      </form>
      <StatRow
        items={[
          { label: 'ページ', value: num(list.length) },
          { label: '表示', value: observed ? showCount(shown) : '—' },
          { label: 'クリック', value: observed ? showCount(clicked) : '—' },
          { label: 'クリック率', value: rate(percent) },
        ]}
      />
      {!data.complete && <Notice tone="warn" label="欠測あり">計測が未取得か不完全なので、クリック率は出さない</Notice>}
      {data.a8.failed && <Notice tone="bad" label="A8 取得失敗">{data.a8.last} の週次取得に失敗した（再認証して次の取得を待つ）</Notice>}
      <p className="m-0 text-sm">
        <DetailSheet trigger="成果と計測の詳細" title="成果と計測の詳細">
          <DetailList
            items={[
              { label: 'A8 の取得', value: data.a8.available && data.a8.collected ? data.a8.collected : '未取得' },
              { label: 'A8 の状態', value: a8Stale ? '暫定' : null },
              { label: 'A8 発生（記事に結べた分）', value: sum('conversions') || '—' },
              { label: '送客元が分からない分', value: data.unknown.count || (data.a8.available && !a8Stale ? 0 : '—') },
            ]}
          />
          <DetailText
            title="数え方"
            items={[
              '訪問は同じ期間の訪問回数。A8 の成果は期間内にクリックされた自サイトの転職案件だけ。発生は取消を含み、確定報酬は最新の明細による。送客元が分からない分は記事に配らない。',
              data.stamp && data.stamp.slice(0, 10) < '2026-12-18' ? '古い計測のため、サイト内を移動した後の動きが最初のページに含まれることがある。' : null,
            ]}
          />
          <DetailText
            title={data.promos.length ? `もしも ${data.promoPeriod.from} 〜 ${data.promoPeriod.to}（案件ごとのみ）` : 'もしも'}
            items={data.promos.length ? data.promos.map(p => `${p.programName}　クリック ${num(p.clicks)}・発生 ${p.conversions}・確定 ${p.approved}・${num(p.revenueYen)}円`) : ['未取得']}
          />
        </DetailSheet>
      </p>
      {list.length ? <DataTable columns={columns} rows={rows} pageSize={size} /> :
        <p className="m-0 text-sm">条件に合う記録がありません。期間や絞り込みを変えてください。</p>}
      {last > 1 && <nav aria-label="ページ送り" className="flex gap-4 text-sm">{page > 1 && <Link href={href({ page: String(page - 1) })}>前へ</Link>}<span>{page} / {last}</span>{page < last && <Link href={href({ page: String(page + 1) })}>次へ</Link>}</nav>}
    </Stack>
  </>;
}
