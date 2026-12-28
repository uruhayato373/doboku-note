import { DetailList, DetailSheet, ScreenTabs, StatusBadge } from '@/components/admin';
import { ListView, type ListColumns, type ListRow } from '@/components/list-page';
import { Stack } from '@/components/layout';
import { PageHead } from '@/components/ui';
import { articlesIndex } from '@/lib/content';
import { GROUP_LABEL } from '@/lib/gallery';
import { qualityCensus, qualityRuleNames, qualitySummary } from '@/lib/quality';
import PoliciesPanel from './PoliciesPanel';

export const dynamic = 'force-dynamic';

const COLUMNS: ListColumns = [
  { key: 'title', label: 'タイトル', wrap: true },
  { key: 'group', label: '分類' },
  { key: 'quality', label: '品質' },
  { key: 'state', label: '状態' },
  { key: 'publishedAt', label: '公開日' },
];

const TABS = [
  { id: 'articles', label: '記事', href: '/content/articles' },
  { id: 'policies', label: '国の計画・施策', href: '/content/articles?tab=policies' },
];

export default async function ContentArticlesPage({ searchParams }: { searchParams: Promise<{ tab?: string; view?: string }> }) {
  const { tab, view } = await searchParams;
  const current = tab === 'policies' ? 'policies' : 'articles';
  return (
    <>
      <PageHead title="サイト記事" />
      <Stack>
        <ScreenTabs tabs={TABS.map((t) => ({ label: t.label, href: t.href, active: t.id === current }))} />
        {current === 'policies' ? <PoliciesPanel view={view} /> : <Articles view={view} />}
      </Stack>
    </>
  );
}

function Articles({ view }: { view?: string }) {
  const { docs } = articlesIndex();
  const quality = qualitySummary();
  const census = qualityCensus();
  const names = qualityRuleNames();
  const lintBySlug = new Map(quality.articles.map((article) => [article.slug, article]));
  const censusBySlug = new Map((census.articles ?? []).map((article) => [article.slug, article]));

  const rows: ListRow[] = docs.map((d) => {
    const lint = lintBySlug.get(d.slug);
    const score = censusBySlug.get(d.slug);
    const highCount = lint
      ? Object.entries(lint.counts).reduce(
          (sum, [rule, count]) => sum + (quality.ruleSeverity[rule] === 'HIGH' ? count : 0),
          0,
        )
      : 0;
    const scoreText = score
      ? score.scored
        ? `採点 ${score.weighted ?? '済'}${score.thin ? '・内容が薄い' : ''}${score.failed ? '・不合格' : ''}`
        : `未採点${score.thin ? '・内容が薄い' : ''}`
      : d.published
        ? '採点データなし'
        : '非公開・採点対象外';
    const violations = lint
      ? Object.entries(lint.counts)
          .sort((a, b) => b[1] - a[1])
          .map(([rule, count]) => `${names[rule] ?? rule}（${count}）`)
      : [];
    const group = GROUP_LABEL[d.group] ?? d.group;

    return {
      id: d.slug,
      views: [d.published ? 'published' : 'unpublished'],
      values: { group, title: d.title, quality: lint?.total ?? 0, state: d.published ? '公開' : '非公開', publishedAt: d.publishedAt ?? null },
      cells: {
        title: (
          <DetailSheet trigger={d.title} title={d.title} description={d.slug}>
            <DetailList
              items={[
                { label: '分類', value: group },
                { label: '採点', value: scoreText },
                { label: '違反', value: violations.length ? violations.map((v) => <div key={v}>{v}</div>) : 'なし' },
              ]}
            />
          </DetailSheet>
        ),
        quality: (
          <span className="flex flex-wrap gap-1">
            {!d.published ? (
              <StatusBadge tone="neutral">対象外</StatusBadge>
            ) : !score ? (
              <StatusBadge tone="neutral">未収集</StatusBadge>
            ) : score.failed ? (
              <StatusBadge tone="bad">不合格</StatusBadge>
            ) : score.scored ? (
              <StatusBadge tone={score.thin ? 'warn' : 'good'}>{score.weighted ?? '採点済'}</StatusBadge>
            ) : (
              <StatusBadge tone="warn">未採点</StatusBadge>
            )}
            {lint ? <StatusBadge tone={highCount > 0 ? 'bad' : 'warn'}>違反{lint.total}</StatusBadge> : null}
          </span>
        ),
        state: <StatusBadge tone={d.published ? 'good' : 'warn'}>{d.published ? '公開' : '非公開'}</StatusBadge>,
        publishedAt: <span className="text-xs text-muted-foreground">{d.publishedAt ?? '—'}</span>,
      },
    };
  });

  return (
    <ListView
      href={(v) => `/content/articles?view=${v}`}
      view={view}
      model={{
        columns: COLUMNS,
        rows,
        views: [
          { id: 'published', label: '公開' },
          { id: 'unpublished', label: '非公開' },
        ],
        search: 'タイトルで絞り込む',
      }}
    />
  );
}
