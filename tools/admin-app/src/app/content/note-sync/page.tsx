import { PageHead } from '@/components/ui';
import { Grid, Stack } from '@/components/layout';
import { TabsList, TabsTrigger } from '@/components/ui/tabs';
import { noteSyncPlan, noteSyncRuns, summarizePlan, summarizeRun, type SyncItem, type SyncPart } from '@/lib/note-sync';
import { NOTE_BASE } from '../../../../../../scripts/lib/site-identity.mjs';
import { jstDateTime } from '@/lib/format';
import { DataTable, DetailList, PanelCard, StatCard, DetailSheet, DetailText, StatusBadge, type DataTableColumn, type DataTableRow } from '@/components/admin';

export const dynamic = 'force-dynamic';

const PART_LABEL: Record<SyncPart, string> = { body: '本文', cover: 'カバー', tags: 'タグ', title: '題名' };
const TABS = [
  { id: 'blocked', label: '止まっている' },
  { id: 'ready', label: '反映待ち' },
  { id: 'runs', label: '週次の結果' },
] as const;
type TabId = (typeof TABS)[number]['id'];

const noteUrl = (noteId: string) => `${NOTE_BASE}/n/${noteId}`;

function Title({ item }: { item: SyncItem }) {
  return (
    <a href={noteUrl(item.noteId)} target="_blank" rel="noreferrer" className="hover:underline">
      {item.title}
    </a>
  );
}

function Parts({ item }: { item: SyncItem }) {
  return (
    <span className="flex flex-wrap gap-1">
      {item.parts.map((p) => (
        <StatusBadge key={p} tone="info">{PART_LABEL[p]}</StatusBadge>
      ))}
      {item.needsPdfPull && <StatusBadge tone="neutral">PDF 取り寄せ</StatusBadge>}
    </span>
  );
}

const partsText = (i: SyncItem) => [...i.parts.map((p) => PART_LABEL[p]), ...(i.needsPdfPull ? ['PDF 取り寄せ'] : [])].join('・');

const BLOCKED_COLUMNS: DataTableColumn[] = [
  { key: 'title', label: '記事', wrap: true },
  { key: 'reason', label: '理由' },
  { key: 'parts', label: '未反映' },
];

type Plan = ReturnType<typeof noteSyncPlan>;
function blockedRows(items: SyncItem[], blockers: Plan['blockers']): DataTableRow[] {
  return items.map((i) => ({
    id: i.path,
    values: { title: i.title, reason: blockers[i.blocker ?? '']?.label ?? i.blocker ?? null, parts: partsText(i) },
    cells: {
      title: (
        <DetailSheet trigger={i.title} title={i.title} description={i.path}>
          <DetailList
            items={[
              { label: '理由', value: blockers[i.blocker ?? '']?.label ?? i.blocker },
              { label: '未反映', value: partsText(i) },
              { label: 'note', value: <a href={noteUrl(i.noteId)} target="_blank" rel="noreferrer">開く</a> },
              { label: '中断', value: i.abort ? `${jstDateTime(i.abort.at, { short: true })} ${i.abort.reason}` : null },
            ]}
          />
          <DetailText title="直し方" items={[blockers[i.blocker ?? '']?.action]} />
        </DetailSheet>
      ),
      reason: blockers[i.blocker ?? '']?.label ?? i.blocker,
      parts: <Parts item={i} />,
    },
  }));
}

const READY_COLUMNS: DataTableColumn[] = [
  { key: 'rank', label: '同期順', num: true },
  { key: 'title', label: '記事', wrap: true },
  { key: 'exam', label: '資格' },
  { key: 'direct', label: '単品（円）', num: true },
  { key: 'share', label: '誌面按分（円）', num: true },
  { key: 'views', label: '前月PV', num: true },
  { key: 'parts', label: '未反映' },
];

function readyRows(items: SyncItem[]): DataTableRow[] {
  return items.map((i) => ({
    id: i.path,
    values: {
      rank: i.rank ?? null, title: i.title, exam: i.exam ?? null, parts: partsText(i),
      direct: i.priority?.directYen ?? null, share: i.priority?.magazineShareYen ?? null, views: i.priority?.pageViews ?? null,
    },
    cells: { title: <Title item={i} />, exam: <span className="text-xs">{i.exam}</span>, parts: <Parts item={i} /> },
  }));
}

const RUN_COLUMNS: DataTableColumn[] = [
  { key: 'finishedAt', label: '終了' },
  { key: 'articlesUpdated', label: '記事 更新', num: true },
  { key: 'articlesFailed', label: '記事 失敗', num: true },
  { key: 'magazinesUpdated', label: 'マガジン 更新', num: true },
];

function runRows(runs: ReturnType<typeof noteSyncRuns>): DataTableRow[] {
  return runs.map((r) => {
    const problems = [...r.articles.failed.map((f) => `${f.path.split('/').slice(-2, -1)[0]}: ${f.reason}`), ...r.magazines.failed.map((f) => `${f.key}: ${f.reason}`), ...r.problems];
    return {
      id: r.startedAt,
      values: { finishedAt: r.finishedAt, articlesUpdated: r.articles.updated.length, articlesFailed: r.articles.failed.length, magazinesUpdated: r.magazines.updated.length },
      cells: {
        finishedAt: problems.length ? (
          <DetailSheet trigger={jstDateTime(r.finishedAt, { short: true })} title={jstDateTime(r.finishedAt, { short: true })} description="失敗・問題">
            <DetailText title="失敗・問題" items={problems} />
          </DetailSheet>
        ) : jstDateTime(r.finishedAt, { short: true }),
        articlesUpdated: `${r.articles.updated.length}/${r.articles.attempted}`,
        magazinesUpdated: `${r.magazines.updated.length}/${r.magazines.attempted}`,
      },
    };
  });
}

const NONE = '記録なし';

/** 計画（今この画面を開いた時点の計算）と、最終実行（sync-log の最終行）を分けて出す。記録が無い値は「記録なし」 */
function StatusPanels({ plan, runs }: { plan: Plan; runs: ReturnType<typeof noteSyncRuns> }) {
  const p = summarizePlan(plan.items);
  const last = summarizeRun(runs.at(-1));
  const cell = (v: number | null | undefined) => (v == null ? NONE : String(v));
  return (
    <Grid min="lg">
      <PanelCard title="計画" description={`作成: ${jstDateTime(new Date().toISOString(), { short: true })}（表示時に計算）`}>
        <Grid min="sm">
          <StatCard label="反映済み" value={cell(plan.counts.synced)} />
          <StatCard label="反映待ち" value={cell(p.ready)} />
          <StatCard label="止まっている" value={cell(p.blocked)} />
          <StatCard label="承認待ち（判断が要る）" value={cell(p.approval)} />
          <StatCard label="添付の再確認（PDF 取り寄せ要）" value={cell(p.pdfPull)} />
        </Grid>
      </PanelCard>
      <PanelCard title="最終実行" description={last ? `終了: ${jstDateTime(last.finishedAt, { short: true })}` : NONE}>
        {last ? (
          <Grid min="sm">
            <StatCard label="実際に成功" value={cell(last.updated)} />
            <StatCard label="失敗" value={cell(last.failed)} />
            <StatCard label="保留（上限・締切）" value={cell(last.deferred)} />
            <StatCard label="未着手" value={cell(last.unprocessed)} />
          </Grid>
        ) : (
          <p className="m-0 text-sm text-muted-foreground">{NONE}（sync-log に実行がない）</p>
        )}
      </PanelCard>
    </Grid>
  );
}

export default async function NoteSyncPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab: tabParam } = await searchParams;
  const plan = noteSyncPlan();
  const runs = noteSyncRuns();
  const blocked = plan.items.filter((i) => i.status === 'blocked');
  const ready = plan.items.filter((i) => i.status === 'ready');
  const tab: TabId = (TABS.find((t) => t.id === tabParam)?.id) ?? (blocked.length ? 'blocked' : 'ready');
  const count: Record<TabId, number> = { blocked: blocked.length, ready: ready.length, runs: runs.length };

  return (
    <Stack>
      <PageHead title="note 反映" />
      {!plan.ok ? (
        <p className="project-warning-text text-sm">
          <StatusBadge tone="bad">取得失敗</StatusBadge> {plan.error}
        </p>
      ) : (
        <>
          <StatusPanels plan={plan} runs={runs} />
          <TabsList aria-label="反映の状態" className="max-w-full justify-start overflow-x-auto">
            {TABS.map((t) => (
              <TabsTrigger key={t.id} href={`/content/note-sync?tab=${t.id}`} active={t.id === tab}>
                {t.label}
                <StatusBadge tone={t.id === 'blocked' && count.blocked ? 'warn' : 'info'}>{count[t.id]}</StatusBadge>
              </TabsTrigger>
            ))}
          </TabsList>

          {tab === 'blocked' && <DataTable columns={BLOCKED_COLUMNS} rows={blockedRows(blocked, plan.blockers)} filter="記事・理由で絞り込む" />}

          {tab === 'ready' && (
            <>
              <p className="text-sm text-muted-foreground">
                直近90日の単品販売額と、マガジン販売額を全収録記事で均等に割った推定額の合計順です。
                同額なら単品販売額、前月の閲覧数、作業の軽さを優先します。該当する記録がない欄は「—」です。
              </p>
              <DataTable columns={READY_COLUMNS} rows={readyRows(ready)} filter="記事・資格で絞り込む" />
            </>
          )}

          {tab === 'runs' && <DataTable columns={RUN_COLUMNS} rows={runRows(runs)} />}
        </>
      )}
    </Stack>
  );
}
