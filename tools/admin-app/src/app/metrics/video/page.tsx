import Link from 'next/link';
import { DataTable, DetailList, DetailSheet, PanelCard, StatRow, StatusBadge, type DataTableColumn, type DataTableRow, type Tone, type UpTo5, FilterBar, FilterChip } from '@/components/admin';
import { Section, Stack } from '@/components/layout';
import { PageHead } from '@/components/ui';
import { videoOutcomes, derivativeLabel } from '@/lib/video-outcomes';
import { LABELS } from '@/lib/lifecycle';
import { num } from '@/lib/format';
import { examLabel, stageClass } from '@/lib/video-board';

export const dynamic = 'force-dynamic';

const PACK_COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'stage', label: '段階' },
  { key: 'title', label: '動画', wrap: true },
  { key: 'sessions', label: 'セッション', num: true },
  { key: 'users', label: 'ユーザー', num: true },
  { key: 'siteNoteClicks', label: 'note へのクリック', num: true },
];

const CAMPAIGN_COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'campaign', label: '流入の名前' },
  { key: 'sessions', label: 'セッション', num: true },
  { key: 'users', label: 'ユーザー', num: true },
];

const YOUTUBE_COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'title', label: '動画', wrap: true },
  { key: 'kind', label: '形式' },
  { key: 'views', label: '視聴回数', num: true },
  { key: 'duration', label: '平均視聴（秒）', num: true },
  { key: 'percentage', label: '平均視聴率（%）', num: true },
];

/** 送客の数。未取得（null）と 0 を薄い字で区別して出す。 */
const count = (n: number | null) => (n === null ? <span className="text-muted-foreground">—</span> : n || <span className="text-muted-foreground">0</span>);

/**
 * /metrics/video — 動画パックの「公開状態 × 送客成果」（read-only）。
 *
 * 計測は CI 供給が正（fetch-metrics.yml の GA4 campaign スナップショット）。
 * **未取得と 0 件を区別**して表示し、未取得のときに全件 0 の緑を出さない。
 */
export default async function VideoOutcomesPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const sp = await searchParams;
  const { rows, metrics, noteClickMetrics, otherCampaigns, youtubeAnalytics, verification } = videoOutcomes();
  const published = rows.filter((r) => r.anyPublished);
  const measurable = metrics.ok ? published.filter((r) => (r.sessions ?? 0) > 0).length : null;

  const packRows: DataTableRow[] = rows.map((r) => ({
    id: r.packId,
    values: {
      stage: r.stage ? LABELS[r.stage] : '不明',
      title: r.title,
      sessions: r.sessions,
      users: r.activeUsers,
      siteNoteClicks: r.siteNoteClicks,
    },
    cells: {
      stage: (
        <StatusBadge tone={stageClass(r.stage) as Tone}>
          {r.stage ? LABELS[r.stage] : '不明'}
        </StatusBadge>
      ),
      title: (
        <DetailSheet trigger={r.title} title={r.title} description={examLabel(r.exam)}>
          <DetailList
            items={[
              { label: '識別名', value: r.packId },
              { label: '誘導先', value: r.cta },
              { label: '企画', value: <Link href={`/content/content~sns/video-packs/${r.exam}/${r.slug}`}>開く</Link> },
              {
                label: '投稿先',
                value:
                  r.derivatives.length === 0
                    ? '未登録'
                    : (
                      <div className="space-y-1">
                        {r.derivatives.map((d) => (
                          <div key={d.key}>
                            {derivativeLabel(d.key)}: {d.stageLabel ?? d.status}
                            {d.url && <a className="ml-1" href={d.url} target="_blank" rel="noreferrer">開く</a>}
                            {d.key.startsWith('shorts') && ['published', 'measured'].includes(d.status) && !d.relatedVideoId && (
                              <span className="ml-1"><StatusBadge tone="bad">関連動画なし</StatusBadge></span>
                            )}
                          </div>
                        ))}
                      </div>
                    ),
              },
            ]}
          />
        </DetailSheet>
      ),
      sessions: count(r.sessions),
      users: count(r.activeUsers),
      siteNoteClicks: count(r.siteNoteClicks),
    },
  }));
  const campaignRows: DataTableRow[] = otherCampaigns.map((c) => ({
    id: c.campaign,
    values: { campaign: c.campaign, sessions: c.sessions, users: c.activeUsers },
  }));
  const titles = new Map(rows.map((r) => [r.packId, r.title]));
  const youtubeRows: DataTableRow[] = youtubeAnalytics.videos.map((v) => {
    const title = titles.get(v.packId) ?? v.packId;
    const traffic = v.trafficSources.slice().sort((a, b) => b.views - a.views).slice(0, 3).map((s) => `${s.type} ${num(s.views)}`).join(' / ');
    return {
      id: v.publicationId,
      values: { title, kind: derivativeLabel(v.kind), views: v.views, duration: v.averageViewDurationSec, percentage: v.averageViewPercentage },
      cells: {
        title: (
          <DetailSheet trigger={title} title={title} description={v.packId}>
            <DetailList items={[{ label: '主な流入元', value: traffic }]} />
          </DetailSheet>
        ),
        views: count(v.views),
        duration: num(v.averageViewDurationSec),
        percentage: num(v.averageViewPercentage),
      },
    };
  });

  const TABS = [
    { id: 'packs', label: '動画別' },
    { id: 'youtube', label: 'YouTube視聴' },
    { id: 'data', label: '計測と照合' },
  ];
  const tab = TABS.some((x) => x.id === sp.tab) ? (sp.tab as string) : 'packs';

  return (
    <>
      <PageHead title="動画成果" />

      <Stack>
        <FilterBar className="mb-0!">
          {TABS.map((x) => (
            <FilterChip key={x.id} active={x.id === tab} href={x.id === 'packs' ? '/metrics/video' : `/metrics/video?tab=${x.id}`}>
              {x.label}
            </FilterChip>
          ))}
        </FilterBar>

        {tab === 'packs' && (
          <>
            <StatRow
              items={[
                { label: '企画', value: rows.length },
                { label: '公開済み', value: published.length },
                { label: '送客あり', value: measurable ?? '—', sub: measurable === null ? '未取得' : undefined },
              ]}
            />
            <DataTable key="packs" columns={PACK_COLUMNS} rows={packRows} filter="動画の題名で絞り込む" />
          </>
        )}

        {tab === 'youtube' && (
          youtubeAnalytics.ok ? (
            <>
              <p className="m-0 text-sm text-muted-foreground">
                {youtubeAnalytics.period?.startDate} 〜 {youtubeAnalytics.period?.endDate}・指標あり {youtubeAnalytics.measured}/{youtubeAnalytics.targets} 本
              </p>
              <DataTable key="youtube" columns={YOUTUBE_COLUMNS} rows={youtubeRows} filter="動画の題名で絞り込む" />
            </>
          ) : (
            <p className="m-0 text-sm"><StatusBadge tone="neutral">未取得</StatusBadge> {youtubeAnalytics.reason}</p>
          )
        )}

        {tab === 'data' && (
          <>
            <PanelCard title="サイトの流入の計測">
              {metrics.ok ? (
                <DetailList
                  items={[
                    { label: '期間', value: `${metrics.startDate} 〜 ${metrics.endDate}` },
                    { label: '取得からの日数', value: <StatusBadge tone={(metrics.ageDays ?? 0) > 9 ? 'warn' : 'good'}>{metrics.ageDays ?? '?'} 日</StatusBadge> },
                    { label: 'note へのクリック', value: noteClickMetrics.ok ? '取得済み' : '未取得' },
                  ]}
                />
              ) : (
                <p className="m-0 text-sm"><StatusBadge tone="bad">未取得</StatusBadge> {metrics.reason}</p>
              )}
            </PanelCard>

            <PanelCard title="公開されているかの照合">
              {!verification.exists ? (
                <StatusBadge tone="neutral">未実行</StatusBadge>
              ) : (
                <Stack gap="sm">
                  <p className="m-0 flex flex-wrap items-center gap-2 text-sm">
                    <StatusBadge tone={verification.findings.length ? 'bad' : 'good'}>
                      {verification.findings.length ? `食い違い ${verification.findings.length} 件` : '食い違いなし'}
                    </StatusBadge>
                    照合 {verification.checked} 件
                    <StatusBadge tone={(verification.ageDays ?? 0) > 14 ? 'warn' : 'neutral'}>
                      {verification.ageDays === null ? '日時不明' : `${verification.ageDays} 日前`}
                    </StatusBadge>
                  </p>
                  {verification.findings.length > 0 && (
                    <ul className="m-0 list-disc pl-5 text-sm">
                      {verification.findings.map((f, i) => (
                        <li key={i}>
                          {titles.get(f.id) ?? f.id}: {f.message}
                        </li>
                      ))}
                    </ul>
                  )}
                </Stack>
              )}
            </PanelCard>

            {metrics.ok && otherCampaigns.length > 0 && (
              <Section title="動画以外の流入">
                <DataTable columns={CAMPAIGN_COLUMNS} rows={campaignRows} />
              </Section>
            )}
          </>
        )}
      </Stack>
    </>
  );
}
