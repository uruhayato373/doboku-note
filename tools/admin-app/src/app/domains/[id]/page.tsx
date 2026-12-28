import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DataTable, FilterBar, FilterChip, FilterSelect, type DataTableColumn, type DataTableRow, type UpTo5 } from '@/components/admin';
import { Section, Stack } from '@/components/layout';
import { PageHead } from '@/components/ui';
import UpcomingEvents from '@/components/UpcomingEvents';
import { domainList, domainOverview } from '@/lib/domains';
import type { ScheduleDomain } from '@/lib/schedule';

export const dynamic = 'force-dynamic';

const TIER: Record<string, string> = { high: '高', mid: '中', low: '低', hold: '判断待ち' };

const CARD_COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'id', label: 'ID' },
  { key: 'title', label: 'タスク', wrap: true },
  { key: 'tier', label: '優先度' },
  { key: 'state', label: '状態' },
];
const MEMBER_COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'name', label: '名前' },
  { key: 'kind', label: '種類' },
  { key: 'role', label: '役割' },
  { key: 'target', label: '対象' },
];
const DOC_COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'name', label: '文書' },
  { key: 'updates', label: '更新' },
  { key: 'approves', label: '承認' },
];
const ROLE_COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'item', label: '項目' },
  { key: 'who', label: '担当' },
  { key: 'note', label: '補足', wrap: true },
];
const DATASET_COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'id', label: 'データ' },
  { key: 'writers', label: '書き手', wrap: true },
];

/** 文書パス → 管理画面の閲覧 URL（docs は /docs、作業マニュアルは /knowledge）。 */
function docHref(path: string): string {
  const noExt = path.replace(/\.md$/, '');
  const [base, rest] = noExt.startsWith('docs/') ? ['/docs', noExt.slice('docs/'.length)] : ['/knowledge', noExt.replace(/^\.claude\/knowledge\//, '')];
  // パスはファイル名由来なので区切りごとに符号化する（href に生の値を入れない）
  return `${base}/${rest.split('/').map(encodeURIComponent).join('/')}`;
}

/**
 * /domains/<id> — 領域の概要。次の予定・やりかけのタスク・使うスキルとエージェント・関連文書を切り替えて見る。
 * 領域の正本は config/domains.json（左メニューの 管理 ＞ 領域の概要 から開く）。
 */
export default async function DomainPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { id } = await params;
  const { tab: tabParam } = await searchParams;
  const o = domainOverview(id);
  if (!o) notFound();
  const { domain, cards, skills, agents, documents, roles, datasets } = o;

  const cardRows: DataTableRow[] = cards.map((c) => {
    const state = c.wip ? '進行中' : c.due ? `期日 ${c.due.slice(5).replace('-', '/')}` : '';
    return {
      id: c.id,
      values: { id: c.id, title: c.title, tier: TIER[c.tier] ?? c.tier, state },
      cells: {
        id: <Link href={`/todo?f=backlog&id=${encodeURIComponent(c.id)}`} className="font-mono text-xs">{c.id}</Link>,
        tier: <span className="text-xs">{TIER[c.tier] ?? c.tier}</span>,
        state: <span className="text-xs">{state}</span>,
      },
    };
  });
  const members = [
    ...skills.map((s) => ({ ...s, kind: 'スキル', role: '', target: '' })),
    ...agents.map((a) => ({ ...a, kind: 'エージェント' })),
  ];
  const memberRows: DataTableRow[] = members.map((x) => ({
    id: x.kind + x.name,
    values: { name: x.name, kind: x.kind, role: x.role, target: x.target },
    cells: {
      name: <span className="font-mono text-xs">{x.name}</span>,
      kind: <span className="text-xs text-muted-foreground">{x.kind}</span>,
      role: <span className="text-xs">{x.role}</span>,
      target: <span className="text-xs text-muted-foreground">{x.target}</span>,
    },
  }));
  const docRows: DataTableRow[] = documents.map((d) => {
    const name = d.path.split('/').pop()!.replace(/\.md$/, '');
    return {
      id: d.path,
      values: { name, updates: d.updates, approves: d.approves },
      cells: {
        name: <Link href={docHref(d.path)} className="text-xs">{name}</Link>,
        updates: <span className="text-xs">{d.updates}</span>,
        approves: <span className="text-xs">{d.approves}</span>,
      },
    };
  });
  const roleItems = roles
    ? [
        { item: '決める', who: roles.decides, note: '' },
        { item: '判断の場', who: roles.review.join('・'), note: '' },
        ...roles.gaps.map((g) => ({ item: `空白: ${g.job}`, who: g.by, note: g.reason })),
      ]
    : [];
  const roleRows: DataTableRow[] = roleItems.map((r) => ({
    id: r.item,
    values: r,
    cells: { item: <span className="text-xs">{r.item}</span>, who: <span className="text-xs">{r.who}</span>, note: <span className="text-xs text-muted-foreground">{r.note}</span> },
  }));
  const unwritten = datasets.filter((d) => d.writers.length === 0).length;
  const datasetRows: DataTableRow[] = datasets.map((d) => {
    const writers = d.writers.join('・') || '未記入';
    return {
      id: d.id,
      values: { id: d.id, writers },
      cells: {
        id: d.area ? (
          <Link href={`/ops/store?k=${encodeURIComponent(d.area)}&d=${encodeURIComponent(domain.id)}&f=${encodeURIComponent(d.id)}`} className="font-mono text-xs" title={d.path}>{d.id}</Link>
        ) : (
          <span className="font-mono text-xs" title={d.path}>{d.id}</span>
        ),
        writers: <span className={d.writers.length ? 'text-xs' : 'text-xs text-muted-foreground'} title={d.writerNote || undefined}>{writers}</span>,
      },
    };
  });

  const tabs = [
    { id: 'tasks', label: 'タスク', count: cards.length },
    { id: 'roles', label: '担当', count: roleRows.length },
    { id: 'data', label: 'データ', count: datasets.length },
    { id: 'members', label: 'スキル・エージェント', count: members.length },
    { id: 'docs', label: '文書', count: documents.length },
  ];
  const tab = tabs.find((t) => t.id === tabParam)?.id ?? 'tasks';

  return (
    <Stack>
      <PageHead title={domain.label} />
      <FilterSelect label="領域" options={domainList().map((d) => ({ label: d.label, href: `/domains/${d.id}?tab=${tab}`, active: d.id === domain.id }))} />
      <UpcomingEvents domain={domain.id as ScheduleDomain} limit={3} />
      <FilterBar className="mb-0!">
        {tabs.map((t) => (
          <FilterChip key={t.id} href={`/domains/${domain.id}?tab=${t.id}`} active={t.id === tab}>
            {t.label} {t.count}
          </FilterChip>
        ))}
      </FilterBar>

      {tab === 'tasks' && (
        <DataTable columns={CARD_COLUMNS} rows={cardRows} filter={cards.length > 30 ? 'ID・タスクで絞り込む' : undefined} emptyText="なし" />
      )}
      {tab === 'roles' && (
        <Section title={`担当（空白 ${roles?.gaps.length ?? 0} 件）`}>
          <DataTable columns={ROLE_COLUMNS} rows={roleRows} emptyText="未設定" />
        </Section>
      )}
      {tab === 'data' && (
        <Section title={`持ち物（書き手未記入 ${unwritten} 件）`}>
          <DataTable columns={DATASET_COLUMNS} rows={datasetRows} filter={datasetRows.length > 20 ? 'データ・書き手で絞り込む' : undefined} emptyText="なし" />
        </Section>
      )}
      {tab === 'members' && (
        <DataTable columns={MEMBER_COLUMNS} rows={memberRows} filter={memberRows.length > 30 ? '名前で絞り込む' : undefined} emptyText="なし" />
      )}
      {tab === 'docs' && (
        <Section title="文書" note={<Link href="/docs" className="text-xs">すべての文書を探す</Link>}>
          <DataTable columns={DOC_COLUMNS} rows={docRows} filter={docRows.length > 30 ? '文書で絞り込む' : undefined} emptyText="なし" />
        </Section>
      )}
    </Stack>
  );
}
