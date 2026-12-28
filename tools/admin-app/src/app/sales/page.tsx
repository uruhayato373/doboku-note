import { DataTable, FilterSelect, PanelCard, type DataTableColumn, type DataTableRow, type UpTo5 } from '@/components/admin';
import { Section, Stack } from '@/components/layout';
import { Notice } from '@/components/list-page';
import { PageHead } from '@/components/ui';
import { BarChart, type Bar } from '@/components/charts/BarChart';
import { yen } from '@/lib/format';
import { salesSummary } from '@/lib/sales';

export const dynamic = 'force-dynamic';

const COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'title', label: '商品', wrap: true },
  { key: 'count', label: '件数', num: true },
  { key: 'revenue', label: '売上', num: true },
];

/** note の売上。グラフで推移を見て、月を選んでその月の商品別を 1 枚の表で読む（?month=YYYY-MM・既定は最新月） */
export default async function SalesPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const { month } = await searchParams;
  const { loaded, months, total } = salesSummary();
  const bars: Bar[] = months.map((m) => ({ label: m.month.slice(2), value: m.revenue }));
  const newest = months.slice().reverse();
  const current = newest.find((m) => m.month === month) ?? newest[0];

  return (
    <>
      <PageHead title="note売上の登録実績" sub={loaded ? `累計 ${yen(total.revenue)} / ${total.count} 件 / ${total.months} ヶ月` : undefined} />

      <Stack>
        {!loaded && (
          <Notice tone="bad" label="確認できない">
            note の売上の台帳を読めなかったので、金額を出していません（0 円ではありません）。
          </Notice>
        )}
        {loaded && (
          <PanelCard title="月次売上推移">
            <BarChart bars={bars} />
          </PanelCard>
        )}
        {current && (
          <>
            <div>
              <FilterSelect
                label="月"
                options={newest.map((m) => ({ label: m.month, href: `/sales?month=${m.month}`, active: m === current }))}
              />
            </div>
            <Section title={`${current.month}　${yen(current.revenue)}（${current.count} 件）`}>
              <DataTable
                key={current.month}
                columns={COLUMNS}
                rows={current.products.map(
                  (p): DataTableRow => ({
                    id: p.title,
                    values: { title: p.title, count: p.count, revenue: p.revenue },
                    cells: { revenue: yen(p.revenue) },
                  }),
                )}
              />
            </Section>
          </>
        )}
      </Stack>
    </>
  );
}
