import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { PageHead } from '@/components/ui';
import MonthPicker from '@/components/MonthPicker';
import { Grid, Section, Stack } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { DataTable, DetailSheet, DetailText, PanelCard, StatCard, StatusBadge, type DataTableColumn, type Tone } from '@/components/admin';
import { monthDay, withUnit, yen } from '@/lib/format';
import { homeAlerts, loadMonthClose } from '@/lib/revenue-home';
import { loadKpiView, type ReceiptChannel } from '@/lib/kpi-tree';
import { jstMonth } from '../../../../scripts/lib/jst-date.mjs';

export const dynamic = 'force-dynamic';

/**
 * トップ = 収益の判断画面。上から、要対応 → 今月の受取と目標 → 月が閉じた収支（受取・費用・差額・広告）
 * → 資格別の流れ（訪問 → note への案内 → 販売 → 手取り）→ 検索。
 * 今月は途中なので、収支と流れは直近の閉じた月で出す（過去の月を選んだときはその月）。月は見出しに書く。
 * 受取額は週次で更新する 3 つの台帳から直接合計する（net-receipts.mjs の monthReceipts）。KPI ツリーの全行は別ページ（docs/strategy/10_KPIツリー.md）。
 */
const RECEIPT_STATUS: Record<ReceiptChannel['status'], { label: string; tone: Tone }> = {
  final: { label: '確定', tone: 'good' },
  'to-date': { label: '途中', tone: 'info' },
  estimate: { label: '推計', tone: 'warn' },
  missing: { label: '未取得', tone: 'bad' },
};

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

const FLOW_COLUMNS: DataTableColumn[] = [
  { key: 'label', label: '資格', wrap: true },
  { key: 'visitors', label: '検索の訪問', num: true },
  { key: 'ctaClicks', label: 'note への案内', num: true },
  { key: 'noteSales', label: 'note の販売', num: true },
  { key: 'receipts', label: '手取り', num: true },
];

const signed = (n: number) => `${n > 0 ? '+' : ''}${n.toLocaleString('en-US')}`;

/** 詳細ページへの入口。カード全体がリンク。 */
function LinkCard({ href, title }: { href: string; title: string }) {
  return (
    <Link href={href} className="rounded-lg text-inherit no-underline hover:no-underline focus-visible:ring-2 focus-visible:ring-ring">
      <PanelCard title={title} className="h-full transition-colors hover:bg-muted/40">
        <div className="flex justify-end text-muted-foreground">
          <ArrowRight className="size-4" />
        </div>
      </PanelCard>
    </Link>
  );
}

export default async function Home({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const { month } = await searchParams;
  const thisMonth = jstMonth();
  const v = loadKpiView(month ?? thisMonth);
  const r = v.receiptsLive;
  const rate = r.total != null && v.goal ? r.total / v.goal.value : null;
  const next = shiftMonth(v.month, 1);
  const close = loadMonthClose(v.month < thisMonth ? v : loadKpiView(shiftMonth(thisMonth, -1)));
  const alerts = homeAlerts();
  const closeLabel = `${Number(close.month.slice(5))}月`;

  return (
    <Stack gap="lg">
      <Stack gap="md">
        <PageHead title="収益" />
        <nav className="flex items-center gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href={`/?month=${shiftMonth(v.month, -1)}`}>← 前の月</Link>
          </Button>
          <MonthPicker month={v.month} max={thisMonth} basePath="/" />
          {next <= thisMonth && (
            <Button asChild variant="outline" size="sm">
              <Link href={`/?month=${next}`}>次の月 →</Link>
            </Button>
          )}
        </nav>

        {alerts.length > 0 && (
          <PanelCard title="要対応">
            <Stack gap="sm">
              {alerts.map((a) => (
                <div key={a.id} className="flex items-baseline gap-2 text-sm">
                  <StatusBadge tone={a.tone}>{a.label}</StatusBadge>
                  <Link href={a.href}>{a.text}</Link>
                </div>
              ))}
            </Stack>
          </PanelCard>
        )}

        <PanelCard title="月の受取額（手数料控除後）">
          <div className="flex flex-col gap-3">
            <div className="text-4xl leading-tight font-extrabold tabular-nums">
              {yen(r.total)}
              {v.goal && <span className="text-xs font-normal text-muted-foreground"> / 目標 {yen(v.goal.value)}</span>}
            </div>
            {rate != null ? (
              <>
                <Progress
                  value={Math.min(100, rate * 100)}
                  className="h-3 max-w-[560px]"
                  indicatorClassName={rate >= 1 ? 'bg-(--good)' : 'bg-(--warn)'}
                />
                <span className="text-xs">
                  達成率 {Math.round(rate * 100)}% ・ あと {yen(Math.max(0, (v.goal?.value ?? 0) - (r.total ?? 0)))}
                </span>
              </>
            ) : (
              <span className="text-xs">{r.total == null ? 'この月の受取額はまだ 1 つも取得していない' : 'この月に適用する目標は無い'}</span>
            )}
            <Stack gap="sm">
              {r.channels.map((c) => (
                <div key={c.id} className="grid grid-cols-[5em_4.5em_7em_1fr] items-center gap-2 text-xs">
                  {c.note ? (
                    <DetailSheet trigger={c.label} title={c.label}>
                      <DetailText title="メモ" items={[c.note]} />
                    </DetailSheet>
                  ) : (
                    <span>{c.label}</span>
                  )}
                  <StatusBadge tone={RECEIPT_STATUS[c.status].tone}>{RECEIPT_STATUS[c.status].label}</StatusBadge>
                  <span className="text-right tabular-nums">{yen(c.value)}</span>
                  <span className="text-muted-foreground">{c.asOf && `${monthDay(c.asOf)} 取得`}</span>
                </div>
              ))}
            </Stack>
          </div>
        </PanelCard>
      </Stack>

      <Section title={`${closeLabel}の収支`}>
        <Grid min="sm">
          <StatCard label="受取" value={yen(close.receipts)} />
          <StatCard label="費用（按分前）" value={yen(close.cost)} />
          <StatCard label="差額" value={yen(close.balance)} />
          <StatCard label="転職広告の確定額" value={yen(close.affiliate?.value)} sub={close.affiliate?.partial ? '取れた案件だけ' : undefined} />
          <StatCard
            label="AdSense（推定）"
            value={yen(close.adsense?.value)}
            sub={close.adsense ? `${monthDay(close.adsense.period.startDate)}〜${monthDay(close.adsense.period.endDate)}` : undefined}
          />
        </Grid>
      </Section>

      <Section title={`${closeLabel}の資格別の流れ`}>
        <DataTable
          columns={FLOW_COLUMNS}
          rows={close.flow.map((f) => ({
            id: f.id,
            values: { label: f.label, visitors: f.visitors, ctaClicks: f.ctaClicks, noteSales: f.noteSales, receipts: f.receipts },
            cells: { receipts: yen(f.receipts) },
          }))}
        />
      </Section>

      <Section title="検索（直近 28 日と前の 28 日）">
        <Grid min="sm">
          {v.search.clusters.map((c) => (
            <StatCard
              key={c.label}
              label={`${c.label}のクリック`}
              value={c.clicks.toLocaleString('en-US')}
              sub={
                <>
                  {c.prevClicks != null && <>前と比べ {signed(c.clicks - c.prevClicks)} ・ </>}
                  {v.search.topLabel} {c.top10} 語{c.prevTop10 != null && `（${signed(c.top10 - c.prevTop10)}）`}
                </>
              }
            />
          ))}
          <StatCard label="インデックス率" value={withUnit(v.site.indexRatio, '%')} />
        </Grid>
      </Section>

      <Section title="詳しく見る">
        <Grid min="md">
          <LinkCard href={`/metrics/kpi?month=${v.month}`} title="KPI ツリー" />
          <LinkCard href="/metrics/traffic" title="集客の推移" />
          <LinkCard href="/metrics/search-strategy" title="検索キーワード" />
        </Grid>
      </Section>
    </Stack>
  );
}
