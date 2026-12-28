import Link from 'next/link';
import { DataTable, DetailList, DetailSheet, type DataTableColumn, type DataTableRow, StatusBadge, type Tone, type UpTo5, FilterBar, FilterChip, FilterSelect } from '@/components/admin';
import { Stack } from '@/components/layout';
import { PageHead } from '@/components/ui';
import { videoPackBoard, examLabel, stageClass } from '@/lib/video-board';
import { STAGE_ORDER, LABELS } from '@/lib/lifecycle';

export const dynamic = 'force-dynamic';

const COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'title', label: '動画', wrap: true },
  { key: 'stage', label: '段階' },
  { key: 'qa', label: '採点', num: true },
];

/**
 * /content/video — 動画パック企画ボード（read-only・DN-0110 Phase 3 の最小版）。
 *
 * 企画（manifest のみ）から公開までを 1 画面で見る。行の組み立ては
 * scripts/lib/video-content-check.mjs の loadPackSummaries（CLI の
 * build-video-pack-index と同一実装）で、ここは絞り込みと表示だけ。
 * 編集・生成・公開ボタンは置かない（管理画面は判断のための読み取り専用）。
 */
export default async function VideoPackBoard({
  searchParams,
}: {
  searchParams: Promise<{ exam?: string; stage?: string }>;
}) {
  const sp = await searchParams;
  const board = videoPackBoard();

  if (!board.ok) {
    return (
      <>
        <PageHead title="動画パック" />
        <p className="text-sm"><StatusBadge tone="bad">未取得</StatusBadge> {board.reason}</p>
      </>
    );
  }

  const exams = [...new Set(board.rows.map((r) => r.exam))].sort();
  const activeExam = exams.includes(sp.exam ?? '') ? sp.exam! : 'all';
  const activeStage = [...STAGE_ORDER, 'unknown'].includes(sp.stage ?? '') ? sp.stage! : 'all';

  const filtered = board.rows.filter(
    (r) =>
      (activeExam === 'all' || r.exam === activeExam) &&
      (activeStage === 'all' || (r.stage ?? 'unknown') === activeStage),
  );

  const link = (patch: Partial<{ exam: string; stage: string }>) => {
    const exam = patch.exam ?? activeExam;
    const stage = patch.stage ?? activeStage;
    const q = new URLSearchParams();
    if (exam !== 'all') q.set('exam', exam);
    if (stage !== 'all') q.set('stage', stage);
    const s = q.toString();
    return '/content/video' + (s ? `?${s}` : '');
  };

  const rows: DataTableRow[] = filtered.map((r) => ({
    id: r.packId,
    values: {
      stage: r.stage ? LABELS[r.stage] : '不明',
      title: r.title,
      qa: r.qa?.avg ?? null,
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
              { label: '悩み', value: r.pain },
              { label: '検索の意図', value: r.intent },
              { label: '誘導先', value: r.cta },
              { label: '台本', value: r.hasScript ? <Link href={`/content/content~sns/video-packs/${r.exam}/${r.slug}/script`}>開く</Link> : null },
              { label: '構成', value: r.hasStoryboard ? '有' : null },
              { label: '素材一式', value: <Link href={`/content/content~sns/video-packs/${r.exam}/${r.slug}`}>開く</Link> },
            ]}
          />
        </DetailSheet>
      ),
      qa: r.qa ? (
        <StatusBadge tone={r.qa.blocks ? 'bad' : 'good'}>
          {r.qa.avg}
          {r.qa.blocks ? `・要修正 ${r.qa.blocks}` : ''}
        </StatusBadge>
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
    },
  }));

  return (
    <>
      <PageHead title="動画パック" />

      <Stack>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <FilterBar className="mb-0!">
            <FilterChip href={link({ stage: 'all' })} active={activeStage === 'all'}>
              すべて {board.rows.length}
            </FilterChip>
            {[...STAGE_ORDER, 'unknown']
              .filter((s) => board.byStage[s])
              .map((s) => (
                <FilterChip key={s} href={link({ stage: s })} active={activeStage === s}>
                  {s === 'unknown' ? '不明' : LABELS[s]} {board.byStage[s]}
                </FilterChip>
              ))}
          </FilterBar>
          <FilterSelect
            label="資格"
            options={[
              { label: '全資格', href: link({ exam: 'all' }), active: activeExam === 'all' },
              ...exams.map((e) => ({ label: examLabel(e), href: link({ exam: e }), active: activeExam === e, count: board.rows.filter((r) => r.exam === e).length })),
            ]}
          />
        </div>
        <DataTable columns={COLUMNS} rows={rows} filter="動画の題名で絞り込む" emptyText="該当なし" />
      </Stack>
    </>
  );
}
