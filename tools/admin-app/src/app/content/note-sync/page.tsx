import { PageHead } from '@/components/ui';
import { Stack } from '@/components/layout';
import { Notice } from '@/components/list-page';
import { noteSyncPlan, noteSyncRuns, summarizePlan, summarizeRun, type SyncItem, type SyncPart } from '@/lib/note-sync';
import { NOTE_BASE } from '../../../../../../scripts/lib/site-identity.mjs';
import { jstDateTime } from '@/lib/format';
import { DataTable, DetailList, DetailSheet, DetailText, ScreenTabs, StatRow, StatusBadge, type DataTableColumn, type DataTableRow, type UpTo5 } from '@/components/admin';

export const dynamic = 'force-dynamic';

const PART_LABEL: Record<SyncPart, string> = { body: '本文', cover: 'カバー', tags: 'タグ', title: '題名' };
const TABS = [
  { id: 'blocked', label: '止まっている' },
  { id: 'ready', label: '反映待ち' },
  { id: 'runs', label: '週次の結果' },
] as const;
type TabId = (typeof TABS)[number]['id'];

const noteUrl = (noteId: string) => `${NOTE_BASE}/n/${noteId}`;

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

const BLOCKED_COLUMNS: UpTo5<DataTableColumn> = [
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

const READY_COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'rank', label: '同期順', num: true },
  { key: 'title', label: '記事', wrap: true },
  { key: 'exam', label: '資格' },
  { key: 'direct', label: '単品（円）', num: true },
  { key: 'parts', label: '未反映' },
];
const yenText = (v: number | null | undefined) => (v == null ? '—' : v.toLocaleString('en-US'));

function readyRows(items: SyncItem[]): DataTableRow[] {
  return items.map((i) => ({
    id: i.path,
    values: { rank: i.rank ?? null, title: i.title, exam: i.exam ?? null, parts: partsText(i), direct: i.priority?.directYen ?? null },
    cells: {
      title: (
        <DetailSheet trigger={i.title} title={i.title}>
          <DetailList
            items={[
              { label: '単品（円）', value: yenText(i.priority?.directYen) },
              { label: '誌面按分（円）', value: yenText(i.priority?.magazineShareYen) },
              { label: '前月PV', value: yenText(i.priority?.pageViews) },
              { label: 'note', value: <a href={noteUrl(i.noteId)} target="_blank" rel="noreferrer">開く</a> },
            ]}
          />
        </DetailSheet>
      ),
      exam: <span className="text-xs">{i.exam}</span>,
      parts: <Parts item={i} />,
    },
  }));
}

const RUN_COLUMNS: UpTo5<DataTableColumn> = [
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

/** 最終実行（sync-log の最終行）の結果。記録が無い値は「—」 */
function LastRun({ runs }: { runs: ReturnType<typeof noteSyncRuns> }) {
  const last = summarizeRun(runs.at(-1));
  if (!last) return <p className="m-0 text-sm text-muted-foreground">実行の記録がありません。</p>;
  const cell = (v: number | null | undefined) => v ?? '—';
  return (
    <>
      <p className="m-0 text-sm text-muted-foreground">最後の実行 {jstDateTime(last.finishedAt, { short: true })}</p>
      <StatRow
        items={[
          { label: '成功', value: cell(last.updated) },
          { label: '失敗', value: cell(last.failed) },
          { label: '保留（上限・締切）', value: cell(last.deferred) },
          { label: '未着手', value: cell(last.unprocessed) },
        ]}
      />
    </>
  );
}

export default async function NoteSyncPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab: tabParam } = await searchParams;
  const plan = noteSyncPlan();
  const runs = noteSyncRuns();
  const blocked = plan.items.filter((i) => i.status === 'blocked');
  const ready = plan.items.filter((i) => i.status === 'ready');
  const tab: TabId = TABS.find((t) => t.id === tabParam)?.id ?? 'blocked';
  const count: Record<TabId, number> = { blocked: blocked.length, ready: ready.length, runs: runs.length };
  const totals = summarizePlan(plan.items);

  return (
    <>
      <PageHead title="note 反映" />
      <Stack>
        {!plan.ok ? (
          <Notice tone="bad" label="取得失敗">{plan.error}</Notice>
        ) : (
          <>
            <ScreenTabs
              tabs={TABS.map((t) => ({ label: `${t.label} ${count[t.id]}`, href: `/content/note-sync?tab=${t.id}`, active: t.id === tab }))}
              links={[{ label: 'note 記事', href: '/content/note' }]}
            />
            <div className="text-sm">
              <DetailSheet trigger="全体の内訳" title="全体の内訳">
                <DetailList
                  items={[
                    { label: '反映済み', value: plan.counts.synced },
                    { label: '反映待ち', value: totals.ready },
                    { label: '止まっている', value: totals.blocked },
                    { label: '承認待ち（判断が要る）', value: totals.approval },
                    { label: 'PDF の取り寄せが要る', value: totals.pdfPull },
                  ]}
                />
              </DetailSheet>
            </div>

            {tab === 'blocked' && (blocked.length ? (
              <DataTable columns={BLOCKED_COLUMNS} rows={blockedRows(blocked, plan.blockers)} filter="記事・理由で絞り込む" />
            ) : (
              <Notice tone="good" label="要対応なし">止まっている記事はありません</Notice>
            ))}

            {tab === 'ready' && (
              <>
                <div className="text-sm">
                  <DetailSheet trigger="同期順の決め方" title="同期順の決め方">
                    <DetailText
                      title="並び順"
                      items={['直近90日の単品販売額と、マガジン販売額を全収録記事で均等に割った推定額の合計順です。同額なら単品販売額、前月の閲覧数、作業の軽さを優先します。該当する記録がない欄は「—」です。']}
                    />
                  </DetailSheet>
                </div>
                <DataTable columns={READY_COLUMNS} rows={readyRows(ready)} filter="記事・資格で絞り込む" />
              </>
            )}

            {tab === 'runs' && (
              <>
                <LastRun runs={runs} />
                <DataTable columns={RUN_COLUMNS} rows={runRows(runs)} />
              </>
            )}
          </>
        )}
      </Stack>
    </>
  );
}
