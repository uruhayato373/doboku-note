import Link from 'next/link';
import { DataTable, DetailList, DetailSheet, ScreenTabs, StatRow, StatusBadge, type DataTableColumn, type UpTo5, type DataTableRow, type Tone } from '@/components/admin';
import { Section, Stack } from '@/components/layout';
import { PageHead } from '@/components/ui';
import LineChart from '@/components/charts/LineChart';
import { qualitySummary, qualityCensus, qualityRuleNames, type Severity } from '@/lib/quality';
import PastExamLedgerPanel from './PastExamLedgerPanel';
import PageProfilesPanel from './PageProfilesPanel';
import { addDays } from '../../../../../scripts/lib/review-week.mjs';
import { todayJst } from '../../../../../scripts/lib/jst-date.mjs';

export const dynamic = 'force-dynamic';

const RULE_COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'rule', label: '規則', wrap: true },
  { key: 'severity', label: '重大度' },
  { key: 'files', label: '記事数', num: true },
  { key: 'total', label: '違反数', num: true },
];
const TABS = [
  { id: 'violations', label: '違反' },
  { id: 'scoring', label: '採点' },
  { id: 'ledger', label: '過去問の照合' },
  { id: 'profiles', label: 'ページの種類' },
];
const SEVERITY: Record<string, { label: string; tone: Tone }> = {
  HIGH: { label: '高', tone: 'bad' },
  MEDIUM: { label: '中', tone: 'warn' },
  LOW: { label: '低', tone: 'neutral' },
};
const severity = (s: Severity) => SEVERITY[s] ?? { label: s, tone: 'warn' as Tone };

export default async function QualityPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const current = TABS.some((x) => x.id === tab) ? (tab as string) : 'violations';
  const data = qualitySummary();
  const census = qualityCensus();
  const names = qualityRuleNames();
  const { totals, articleCount, byRule, history } = data;

  const burndown = (() => {
    const byDate: Record<string, (typeof history)[number]> = {};
    for (const h of history) byDate[h.date] = h;
    return Object.values(byDate)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((p) => ({ label: p.date.slice(5), value: p.violations }));
  })();
  // 推移の記録（npm run quality-snapshot）は手動。最後の点が 30 日より古ければ、今の傾向に見えないよう出さない
  const lastPoint = history.map((h) => h.date).sort().at(-1);
  const trendFresh = lastPoint != null && lastPoint >= addDays(todayJst(), -30);

  const ruleRows: DataTableRow[] = byRule.map((r) => {
    const name = names[r.rule] ?? r.rule;
    const sev = severity(r.severity);
    return {
      id: r.rule,
      values: { rule: name, severity: ['HIGH', 'MEDIUM', 'LOW'].indexOf(r.severity), files: r.files, total: r.total },
      cells: {
        rule: (
          <DetailSheet trigger={name} title={name}>
            <DetailList items={[{ label: '規則の番号', value: r.rule }]} />
          </DetailSheet>
        ),
        severity: <StatusBadge tone={sev.tone}>{sev.label}</StatusBadge>,
      },
    };
  });
  const c = (census.totals ?? {}) as Record<string, number>;
  const stat = (v: number | undefined) => v ?? '—';

  return (
    <>
      <PageHead title="品質概観" sub={`違反のある記事 ${articleCount} 件`} />
      <Stack>
        <ScreenTabs tabs={TABS.map((x) => ({ label: x.label, href: x.id === 'violations' ? '/quality' : `/quality?tab=${x.id}`, active: x.id === current }))} />
        {current === 'profiles' && <PageProfilesPanel />}
        {current === 'violations' && (
          <>
            <StatRow
              items={[
                { label: '重大度 高', value: totals.HIGH ?? 0 },
                { label: '重大度 中', value: totals.MEDIUM ?? 0 },
                { label: '重大度 低', value: totals.LOW ?? 0 },
              ]}
            />
            {trendFresh && burndown.length >= 2 && (
              <Section title="違反の推移">
                <LineChart points={burndown} color="var(--accent)" />
              </Section>
            )}
            <DataTable columns={RULE_COLUMNS} rows={ruleRows} filter="規則で絞り込む" />
          </>
        )}

        {current === 'scoring' && (
          <>
            {!census.present ? (
              <p className="m-0 text-sm text-muted-foreground">採点の集計がまだありません。</p>
            ) : (
              <>
                <StatRow
                  items={[
                    { label: '公開ページ', value: stat(c.total) },
                    { label: '採点済み', value: stat(c.scored), sub: c.coverage_pct != null ? `${c.coverage_pct}%` : undefined },
                    { label: '未採点', value: stat(c.unscored) },
                    { label: '不合格', value: stat(c.failed) },
                  ]}
                />
                <p className="m-0 text-sm text-muted-foreground">
                  内容が薄い {c.thin ?? '—'} 件 · 書き直し待ち {census.rewrite_queue_count} 件
                </p>
              </>
            )}
            <p className="m-0 text-sm">
              <Link href="/quality/progress">総監キーワードの進捗を開く</Link>
            </p>
          </>
        )}

        {current === 'ledger' && <PastExamLedgerPanel />}
      </Stack>
    </>
  );
}
