import { DataTable, DetailList, DetailSheet, StatRow, StatusBadge, FilterBar, FilterChip } from '@/components/admin';
import { Section, Stack } from '@/components/layout';
import { PageHead } from '@/components/ui';
import { affiliateSummary, affiliatePlacements, affiliateExperiments, affiliateRules, affiliateClickLog, affiliateConversions } from '@/lib/affiliate';
import { num, yen } from '@/lib/format';
import { pageTitleOf } from '@/lib/page-titles';

export const dynamic = 'force-dynamic';

const rate = (c: number, i: number) => (i ? `${((c / i) * 100).toFixed(2)}%` : '—');
const md = (d: string) => d.slice(5).replace('-', '/');

/**
 * /affiliate — 人が月に一度見る最小限。改善の判断はサイト内の配置別クリック（GA4）で行い、
 * A8 は成果（発生・確定）だけを見る（A8 のクリックは stats47 と同居の口座なので分母に使わない）。
 * 配置の名前と撤去は config/cta-placements.json、数字は data/analysis/career-funnel.json（週次 CI）と data/a8/report-log.json。
 */
const TABS = [
  { id: 'placement', label: '配置' },
  { id: 'a8', label: 'A8' },
  { id: 'clicks', label: 'クリック' },
] as const;
type TabId = (typeof TABS)[number]['id'];

export default async function AffiliatePage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const current: TabId = TABS.some((t) => t.id === tab) ? (tab as TabId) : 'placement';
  const { collected, period, surfaceTotals, programs, missingPrograms, siteMonths, crossCheckBadge } = affiliateSummary();
  const got = surfaceTotals.filter((x) => x.collected);
  const sumOf = (f: 'conversions' | 'revenueYen') => (got.length ? got.reduce((a, x) => a + (x[f] ?? 0), 0) : null);
  const placements = affiliatePlacements();
  const experiments = affiliateExperiments();
  const { rows: rules, window: ruleWindow, unattributed } = affiliateRules();
  const clickLog = affiliateClickLog();
  const conversions = affiliateConversions();
  const active = placements.rows.filter((r) => !r.retired);
  const clicks = active.reduce((s, r) => s + r.clicks, 0);
  const imps = active.reduce((s, r) => s + r.impressions, 0);
  const win = placements.window ? `${md(placements.window.start)}〜${md(placements.window.end)}` : null;
  const month = period?.singleMonth ?? '';
  // ページ別から数えた窓は、ルールごとに数字が分かれている（面の合計ではない）
  const byPage = ruleWindow?.source === 'page';
  // 面の合計の窓で全ルールが窓の途中から有効なら、行ごとの印は出さない
  const allPartial = !byPage && rules.length > 0 && rules.every((r) => r.partial);
  const nextChecks = experiments.map((x) => x.nextCheck).sort().map((d) => (d ? md(d) : '未設定')).join('・');
  const title = pageTitleOf();

  return (
    <>
      <PageHead title="アフィリエイト" sub={nextChecks ? `次の判定 ${nextChecks}` : undefined} />
      <Stack>
        <FilterBar className="mb-0!">
          {TABS.map((t) => (
            <FilterChip key={t.id} active={t.id === current} href={t.id === 'placement' ? '/affiliate' : `/affiliate?tab=${t.id}`}>
              {t.label}
            </FilterChip>
          ))}
        </FilterBar>
        <StatRow
          items={[
            { label: win ? `サイト内クリック ${win}` : 'サイト内クリック', value: placements.rows.length ? clicks : '—' },
            { label: 'クリック率（今の配置）', value: rate(clicks, imps) },
            { label: `A8 発生 ${month}`, value: collected ? num(sumOf('conversions')) : '—' },
            { label: `A8 確定額 ${month}`, value: collected ? yen(sumOf('revenueYen')) : '—' },
          ]}
        />

        {current === 'placement' && (
          <>
            <Section title={<>配置ごと{placements.stale && <> <StatusBadge tone="warn">集計が古い</StatusBadge></>}</>}>
              <DataTable
                columns={[
                  { key: 'label', label: '配置' },
                  { key: 'impressions', label: '表示', num: true },
                  { key: 'clicks', label: 'クリック', num: true },
                  { key: 'rate', label: '率', num: true },
                ]}
                rows={placements.rows.map((r) => ({
                  id: r.placement,
                  values: { label: r.label, impressions: r.impressions, clicks: r.clicks, rate: r.impressions ? r.clicks / r.impressions : null },
                  cells: {
                    label: (
                      <>
                        {r.label}{' '}
                        {r.retired && <StatusBadge tone="neutral">撤去{r.retiredAt ? ` ${md(r.retiredAt)}` : ''}</StatusBadge>}
                      </>
                    ),
                    clicks: <span className={!r.retired && r.clicks === 0 && r.impressions >= 1000 ? 'project-warning-text' : undefined}>{r.clicks}</span>,
                    rate: rate(r.clicks, r.impressions),
                  },
                }))}
                emptyText="まだ計測していない"
              />
            </Section>
            <Section title={<>広告ルールごと{unattributed && unattributed.clicks > 0 && <> <StatusBadge tone="warn" title="撤去前の面・ラベル未登録・ページ不明">ルールに当たらないクリック {unattributed.clicks}</StatusBadge></>}</>}>
              <DataTable
                columns={[
                  { key: 'ruleId', label: 'ルール' },
                  { key: 'program', label: '案件' },
                  { key: 'impressions', label: '表示', num: true },
                  { key: 'clicks', label: 'クリック', num: true },
                  { key: 'rate', label: '率', num: true },
                ]}
                rows={rules.map((r) => {
                  const shared = r.impressionsShared + r.clicksShared > 0;
                  return {
                    id: r.ruleId,
                    values: {
                      ruleId: `${r.ruleId} ${r.slotLabel}`,
                      program: r.program,
                      impressions: r.impressions,
                      clicks: r.clicks,
                      rate: r.impressions && !shared ? r.clicks / r.impressions : null,
                    },
                    cells: {
                      ruleId: (
                        <>
                          <DetailSheet trigger={r.ruleId} title={r.ruleId} description={r.program}>
                            <DetailList
                              items={[
                                { label: '面', value: r.slotLabel },
                                { label: '同じ面を分け合ったルール', value: r.sharedWith.join('・') },
                                { label: '前後と分けられない分', value: byPage && shared ? `表示 ${r.impressionsShared}・クリック ${r.clicksShared}` : null },
                              ]}
                            />
                          </DetailSheet>{' '}
                          {!r.open && <StatusBadge tone="neutral">終了</StatusBadge>}{' '}
                          {!byPage && r.partial && !allPartial && <StatusBadge tone="info">窓の一部</StatusBadge>}{' '}
                          {(byPage ? shared : r.sharedWith.length > 0) && <StatusBadge tone="info">数字が混ざる</StatusBadge>}
                        </>
                      ),
                      rate: shared ? '—' : rate(r.clicks, r.impressions),
                    },
                  };
                })}
                filter="ルール・案件・面で絞り込み"
                emptyText="まだ計測していない"
              />
            </Section>
          </>
        )}

        {current === 'a8' && (
          <>
            <Section title={<>案件ごと{crossCheckBadge && <> <StatusBadge tone={crossCheckBadge.tone}>{crossCheckBadge.text}</StatusBadge></>}{missingPrograms.length > 0 && <> <StatusBadge tone="warn">集計から漏れた案件 {missingPrograms.length} 件</StatusBadge></>}</>}>
              <DataTable
                columns={[
                  { key: 'program', label: '案件' },
                  { key: 'conversions', label: '発生', num: true },
                  { key: 'approved', label: '確定', num: true },
                  { key: 'revenueYen', label: '確定額', num: true },
                ]}
                rows={programs.map((p) => ({
                  id: p.programId ?? p.programRaw,
                  values: { program: p.program, conversions: p.conversions, approved: p.approved, revenueYen: p.revenueYen },
                  cells: { revenueYen: yen(p.revenueYen) },
                }))}
                emptyText={collected ? '該当なし' : 'まだ取得していない'}
              />
            </Section>

            <Section title="月ごと">
              <DataTable
                columns={[
                  { key: 'month', label: '月' },
                  { key: 'site', label: '掲載先' },
                  { key: 'clicks', label: 'クリック', num: true },
                  { key: 'conversions', label: '発生', num: true },
                  { key: 'revenueYen', label: '確定額', num: true },
                ]}
                rows={siteMonths.map((r) => ({
                  id: `${r.month}-${r.label}`,
                  values: { month: r.month, site: r.label, clicks: r.clicks, conversions: r.conversions, revenueYen: r.revenueYen },
                  cells: {
                    month: (
                      <DetailSheet trigger={r.month} title={`${r.month}・${r.label}`}>
                        <DetailList items={[{ label: '確定', value: r.approved }, { label: '未確定', value: r.pendingCount }, { label: '取消', value: r.cancelledCount }]} />
                      </DetailSheet>
                    ),
                    revenueYen: yen(r.revenueYen),
                  },
                }))}
                emptyText={collected ? '単月の取得なし' : 'まだ取得していない'}
              />
            </Section>

            <Section title="成果の出どころ">
              <DataTable
                columns={[
                  { key: 'clickedAt', label: 'クリック' },
                  { key: 'program', label: '案件' },
                  { key: 'status', label: '状態' },
                  { key: 'gross', label: '発生額', num: true },
                ]}
                rows={conversions.map((c, i) => {
                  const at = c.clickedAt.slice(5, 16).replace('-', '/').replace('T', ' ');
                  return {
                    id: `${c.clickedAt}-${i}`,
                    values: { clickedAt: at, program: c.program ?? '（不明）', status: c.status, gross: yen(c.grossRevenueYen) },
                    cells: {
                      clickedAt: (
                        <DetailSheet trigger={at} title={`${c.program ?? '（不明）'}・${at}`}>
                          <DetailList items={[{ label: 'ページ', value: c.page ? title(c.page) : '（不明）' }, { label: '候補の広告ルール', value: c.rules }]} />
                        </DetailSheet>
                      ),
                    },
                  };
                })}
                emptyText="成果なし"
              />
            </Section>
          </>
        )}

        {current === 'clicks' && (
          <DataTable
            key="clicks"
            columns={[
              { key: 'date', label: '日付' },
              { key: 'page', label: 'ページ', wrap: true },
              { key: 'program', label: '案件' },
              { key: 'slot', label: '面' },
              { key: 'clicks', label: 'クリック', num: true },
            ]}
            rows={clickLog.map((c, i) => ({
              id: `${c.date}-${c.page}-${c.slotLabel}-${i}`,
              values: { date: c.date, page: title(c.page), program: c.program ?? '（不明）', slot: c.slotLabel, clicks: c.clicks },
              cells: {
                page: (
                  <DetailSheet trigger={title(c.page)} title={title(c.page)} description={c.date}>
                    <DetailList items={[{ label: 'ページ', value: c.page }, { label: '広告ルール', value: c.ruleId }]} />
                  </DetailSheet>
                ),
              },
            }))}
            filter="ページ・案件・面で絞り込み"
            emptyText={byPage ? 'この期間のクリックなし' : 'まだ計測していない'}
          />
        )}
      </Stack>
    </>
  );
}
