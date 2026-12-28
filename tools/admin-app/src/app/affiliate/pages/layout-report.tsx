import Link from 'next/link';
import { DataTable, DetailList, DetailSheet, DetailText, FilterBar, FilterChip, FilterSelect, StatRow, type DataTableColumn, type DataTableRow, type UpTo5 } from '@/components/admin';
import { PageHead } from '@/components/ui';
import { Stack } from '@/components/layout';
import { num } from '@/lib/format';
import { getCategoryLabel, getAllCategories } from '../../../../../../src/lib/categories';
import { getAffiliatePages } from '@/lib/affiliate-pages';


export default async function AffiliatePagesPage({ searchParams }: { searchParams: Promise<{ filter?: string; agency?: string; kind?: string; category?: string; page?: string }> }) {
  const params = await searchParams;
  const data = await getAffiliatePages();
  const filter = ['inline-zero', 'impression-zero'].includes(params.filter ?? '') ? params.filter! : '';
  const agency = params.agency ?? '';
  const kind = params.kind ?? '';
  const category = params.category ?? '';
  const categorySet = new Set(data.pages.filter(p => !kind || p.pageKind === kind).map(p => p.category));
  const categoryOptions = getAllCategories().filter(c => categorySet.has(c.slug));
  const filtered = data.pages.filter((p) => (!kind || p.pageKind === kind) && (!category || p.category === category) && (!agency || p.agency === agency) && (filter !== 'inline-zero' || p.insertAt.length === 0) && (filter !== 'impression-zero' || p.impressions === 0));
  const pageCount = Math.max(1, Math.ceil(filtered.length / 25));
  const page = Math.min(pageCount, Math.max(1, Math.floor(Number(params.page) || 1)));
  const href = (changes: Record<string, string>) => {
    const query = new URLSearchParams({ view: 'layout', filter, agency, kind, category, ...changes, page: changes.page ?? '' });
    for (const [k, v] of [...query]) if (!v) query.delete(k);
    return `/affiliate/pages?${query}`;
  };
  const columns: UpTo5<DataTableColumn> = [
    { key: 'title', label: 'ページ', wrap: true, sortable: false },
    { key: 'chars', label: '本文の字数', num: true, sortable: false },
    { key: 'inline', label: '本文中の枠', num: true, sortable: false },
    { key: 'impressions', label: '表示', num: true, sortable: false },
    { key: 'links', label: '確認', sortable: false },
  ];
  const rows: DataTableRow[] = filtered.slice((page - 1) * 25, page * 25).map((p) => ({
    id: p.path,
    values: { title: p.title, chars: p.chars, inline: p.insertAt.length, impressions: p.impressions },
    cells: {
      title: (
        <DetailSheet trigger={p.title} title={p.title} description={p.path}>
          <DetailList items={[{ label: '表の数', value: p.tables }, { label: '枠を置かない理由', value: p.inlineReason }]} />
          <DetailText title="本文中の枠の位置" items={p.insertAt.map((s) => s.afterLabel)} />
          <DetailText title="画像の面・案件・素材" items={p.slotDetails.map((r) => `${r.slot}: ${r.program} ${r.creative}（ピクセル ${r.pixel || '—'}・表示 ${p.slotImpressions === null ? '未取得' : num(p.slotImpressions[r.slot] ?? 0)}）`)} />
          <p>{p.crops.length ? p.crops.map((c) => <a key={c.href} href={c.href} target="_blank" rel="noreferrer" className="mr-3 underline">{c.label}</a>) : '撮影していないので見た目は未確認'}</p>
        </DetailSheet>
      ),
      links: <a href={`http://localhost:3020${p.path}`} target="_blank" rel="noreferrer">開く</a>,
    },
  }));
  const agencies = [...new Map(data.pages.filter(p => p.agency).map((p) => [p.agency, p.agencyName]))];
  return <>
    <PageHead title="ページ別の広告" sub={data.loaded ? `計測 ${data.reportDate} 取得（${data.period}）${data.truncated ? '・一部省略' : ''}` : '表示の計測なし'} />
    <Stack>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <FilterBar className="mb-0!">
          <FilterChip active={false} href="/affiliate/pages">記事ごとの実績</FilterChip>
          <FilterChip active href="/affiliate/pages?view=layout">配置・素材の確認</FilterChip>
        </FilterBar>
        <FilterSelect label="種類" options={[['', '全種類'], ['doc', '記事'], ['standards', '基準書']].map(([value, label]) => ({ label, href: href({ kind: value, category: '', agency: '' }), active: kind === value }))} />
        <FilterSelect label="カテゴリ" options={[{ label: '全カテゴリ', href: href({ category: '' }), active: !category }, ...categoryOptions.map(({ slug: c }) => ({ label: getCategoryLabel(c), href: href({ category: c }), active: category === c }))]} />
        <FilterSelect label="状態" options={[['', 'すべて'], ['inline-zero', '本文中の枠なし'], ['impression-zero', '表示 0']].map(([value, label]) => ({ label, href: href({ filter: value }), active: filter === value }))} />
        <FilterSelect label="機関" options={[{ label: '全機関', href: href({ agency: '' }), active: !agency }, ...agencies.map(([id, name]) => ({ label: name, href: href({ agency: id }), active: agency === id }))]} />
      </div>
      <StatRow
        items={[
          { label: '本文中の枠なし', value: num(data.distribution[0]) },
          { label: '枠 1', value: num(data.distribution[1]) },
          { label: '枠 2', value: num(data.distribution[2]) },
          { label: '枠 3', value: num(data.distribution[3]) },
        ]}
      />
      <p className="m-0 text-xs text-muted-foreground">{num(filtered.length)} 件・本文の字数の多い順</p>
      <DataTable columns={columns} rows={rows} />
      {pageCount > 1 && <nav aria-label="ページ送り" className="flex gap-4 text-sm">{page > 1 && <Link href={href({ page: String(page - 1) })}>前へ</Link>}<span>{page} / {pageCount}</span>{page < pageCount && <Link href={href({ page: String(page + 1) })}>次へ</Link>}</nav>}
    </Stack>
  </>;
}
