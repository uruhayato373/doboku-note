import Link from 'next/link';
import UpcomingEvents from '@/components/UpcomingEvents';
import { DataTable, DetailList, DetailSheet, DetailText, StatusBadge, type DataTableColumn, type DataTableRow, type UpTo5, FilterBar, FilterChip } from '@/components/admin';
import { Section, Stack } from '@/components/layout';
import { PageHead } from '@/components/ui';
import { snsBoard, figureBoard } from '@/lib/sns-board';
import { videoSnsJoin } from '@/lib/video-sns-join';
import { derivativeLabel } from '@/lib/video-outcomes';
import { jstDateTime, num } from '@/lib/format';
import { examLabel, videoPackBoard } from '@/lib/video-board';
import { findRepoRoot } from '@/lib/repo-root';
import { loadChannelStock } from '../../../../../scripts/lib/channel-stock.mjs';

export const dynamic = 'force-dynamic';

const FIGURE_COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'needs', label: '学習テーマ', wrap: true },
  { key: 'state', label: '素材' },
  { key: 'ig', label: 'Instagram' },
  { key: 'x', label: 'X' },
];

const TABS = [
  { id: 'stock', label: '保管と予約', links: [{ label: 'SNS の予定', href: '/schedule?dom=sns' }] },
  { id: 'figures', label: '図解素材', links: [] },
  { id: 'instagram', label: 'Instagram', links: [{ label: 'Instagram の画像・動画', href: '/gallery/sns?ch=instagram' }] },
  { id: 'x', label: 'X', links: [{ label: '月次計画', href: '/sns/x/plans' }, { label: 'X の画像', href: '/gallery/sns?ch=x' }] },
  { id: 'video', label: '動画', links: [{ label: '動画パック', href: '/content/video' }] },
] as const;

const CHANNEL_COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'channel', label: 'チャネル' },
  { key: 'stock', label: '保管中', num: true },
  { key: 'decided', label: '出すと決めた', num: true },
  { key: 'scheduled', label: '予約済み', num: true },
];

const STOCK_COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'title', label: '作品', wrap: true },
  { key: 'channel', label: 'チャネル' },
  { key: 'stage', label: '段階' },
  { key: 'at', label: '日時' },
];

const IG_COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'exam', label: '資格' },
  { key: 'done', label: '投稿済み', num: true },
  { key: 'progress', label: '進み', num: true },
  { key: 'formats', label: 'カルーセル / リール / ストーリー', num: true, sortable: false },
];

const X_COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'name', label: '下書きのまとまり' },
  { key: 'posted', label: '投稿済み', num: true },
  { key: 'queued', label: '予約投入済み', num: true },
  { key: 'scheduled', label: '未投入', num: true },
  { key: 'draft', label: '下書き', num: true },
];

const DERIVATIVE_COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'title', label: '動画', wrap: true },
  { key: 'derivative', label: '投稿先' },
  { key: 'status', label: '状態' },
  { key: 'link', label: '公開先', sortable: false },
];

const STATUS: Record<string, string> = {
  draft: '下書き', scheduled: '予約済み', queued: '予約投入済み', posted: '投稿済み', published: '公開済み', stopped: '停止', retired: '停止',
  qa_passed: '確認済み', approved: '承認済み', uploaded_private: '非公開で投稿済み', stocked: '保管中', measured: '計測済み', unknown: '不明',
};
const statusLabel = (s: string) => STATUS[s] ?? s;

const readinessLabel = (r: string) => (r === 'ready' ? '素材準備済' : r === 'restore' ? 'Driveから要復元' : '要確認');

type TabId = (typeof TABS)[number]['id'];

export default async function SnsBoardPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const { ig, x } = await snsBoard();
  const join = videoSnsJoin();
  const figures = await figureBoard();

  const figureRows: DataTableRow[] = figures.rows.map((row) => {
    const xStatus = row.x.map((item) => statusLabel(item.status)).join('・') || '未作成';
    return {
      id: row.pack,
      values: { needs: row.needs, state: readinessLabel(row.readiness), ig: statusLabel(row.igStatus), x: xStatus },
      cells: {
        needs: (
          <DetailSheet trigger={row.needs} title={row.needs} description={row.pack}>
            <DetailList
              items={[
                { label: '素材', value: readinessLabel(row.readiness) },
                { label: '保管した画像', value: `${row.archivedCount} / ${row.assets.length}` },
                { label: '手元の画像', value: `${row.localCount} / ${row.assets.length}` },
                { label: '元図', value: row.figure ? <a href={`/media/posts/${row.figure.slice('content/site/'.length)}`}>元図を開く</a> : null },
                { label: 'Instagram', value: <Link href={`/content/content~sns/${row.dir.slice('content/sns/'.length)}`}>原稿を開く</Link> },
                {
                  label: '画像',
                  value: (
                    <span className="flex flex-wrap gap-2">
                      {row.assets.filter(asset => asset.rel.startsWith(row.dir)).map((asset, i) => asset.local
                        ? <a key={asset.rel} href={`/media/sns/${asset.rel.slice('content/sns/'.length)}`}>{i + 1}枚目</a>
                        : <span key={asset.rel}>{i + 1}枚目 要復元</span>)}
                    </span>
                  ),
                },
                {
                  label: 'X',
                  value: row.x.length ? (
                    <span className="flex flex-col">
                      {row.x.map(item => <span key={`${item.draft}-${item.tweet}`}>
                        <Link href={`/content/content~sns/x/draft/${item.draft}/tweets.md`}>原稿 #{item.tweet}</Link>
                        {row.assets.find(asset => asset.rel === `content/sns/x/draft/${item.draft}/${item.file}`)?.local && <a className="ml-2" href={`/media/sns/x/draft/${item.draft}/${item.file}`}>画像</a>}
                      </span>)}
                    </span>
                  ) : null,
                },
              ]}
            />
            <DetailText title="確認事項" items={row.issues} />
          </DetailSheet>
        ),
        state: <StatusBadge tone={row.readiness === 'ready' ? 'good' : 'warn'}>{readinessLabel(row.readiness)}</StatusBadge>,
      },
    };
  });

  const igRows: DataTableRow[] = Object.entries(ig.byExam).map(([exam, s]) => ({
    id: exam,
    values: {
      exam: examLabel(exam),
      done: s.done,
      progress: s.total > 0 ? s.done / s.total : null,
      formats: `${s.carousel} / ${s.reels} / ${s.stories}`,
    },
    cells: {
      done: `${num(s.done)} / ${num(s.total)}`,
      progress: s.total > 0 ? `${Math.round((s.done / s.total) * 100)}%` : '—',
    },
  }));

  const xRows: DataTableRow[] = x.drafts.map((d) => ({
    id: d.name,
    values: { name: d.name, posted: d.counts.posted!, queued: d.counts.queued!, scheduled: d.counts.scheduled!, draft: d.counts.draft! },
    cells: {
      name: (
        <DetailSheet trigger={d.name} title={d.name}>
          <DetailList
            items={[
              { label: '投稿の数', value: d.total },
              { label: '最後の予定・投稿', value: d.updatedAt?.slice(0, 10) },
              { label: '原稿', value: <Link href={`/content/content~sns/x/draft/${d.name}/tweets.md`}>開く</Link> },
            ]}
          />
        </DetailSheet>
      ),
    },
  }));

  const derivativeRows: DataTableRow[] = join.packDerivatives.flatMap((p) =>
    p.derivatives.map((d): DataTableRow => ({
      id: `${p.packId}-${d.key}`,
      values: { title: p.title, derivative: derivativeLabel(d.key), status: statusLabel(d.status), link: null },
      cells: {
        title: <Link href={`/content/content~sns/video-packs/${p.exam}/${p.slug}`}>{p.title}</Link>,
        status: (
          <span className="flex flex-wrap items-center gap-1">
            {statusLabel(d.status)}
            {d.key.startsWith('shorts') && d.videoId && !d.relatedVideoId && <StatusBadge tone="bad">関連動画なし</StatusBadge>}
          </span>
        ),
        link: d.videoId ? <a href={`https://youtu.be/${d.videoId}`} target="_blank" rel="noreferrer">開く</a> : '—',
      },
    })),
  );

  const current = TABS.find((t) => t.id === tab) ?? TABS[0];
  // 保管と予約は全チャネルの台帳を読むので、開いたときだけ読む
  let stock: ReturnType<typeof loadChannelStock> | null = null;
  let stockError: string | null = null;
  if (current.id === 'stock') {
    try { stock = loadChannelStock(findRepoRoot()); } catch (e) { stockError = (e as Error).message; }
  }
  // 短尺は作品名が無いので、動画パックの題名で呼ぶ
  const board = current.id === 'stock' ? videoPackBoard() : null;
  const packTitles = new Map(board?.ok ? board.rows.map((r) => [`${r.exam}/${r.slug}`, r.title]) : []);
  const channelRows: DataTableRow[] = (stock ?? []).map((c) => ({
    id: c.id,
    values: { channel: c.label, stock: c.stock.length, decided: c.decided.length, scheduled: c.scheduled.length },
    cells: {
      channel: (
        <DetailSheet trigger={c.label} title={c.label} description="作る作業は保管まで。運営者が出すと決めたものだけに日時を付ける。">
          <DetailText title="出すと決めたら" items={[c.decide]} />
        </DetailSheet>
      ),
    },
  }));
  // 手を打つもの（出すと決めたのに予約していない）を先に
  const stockRows: DataTableRow[] = ([['出すと決めた', 'decided'], ['保管中', 'stock']] as const).flatMap(([stage, key]) =>
    (stock ?? []).flatMap((c) => c[key].map((s): DataTableRow => {
      const title = c.id === 'youtube-short' ? `${packTitles.get(s.id.split('/youtube.')[0]) ?? s.title}（ショート）` : s.title;
      return {
        id: `${c.id}:${s.id}`,
        values: { title, channel: c.label, stage, at: s.at },
        cells: {
          title: (
            <DetailSheet trigger={title} title={title} description={c.label}>
              <DetailList items={[{ label: '識別名', value: s.id }]} />
            </DetailSheet>
          ),
          stage: <StatusBadge tone={key === 'stock' ? 'neutral' : 'good'}>{stage}</StatusBadge>,
          at: s.at ? jstDateTime(s.at, { short: true }) : '—',
        },
      };
    })),
  );
  return (
    <>
      <PageHead title="投稿状況" />
      <Stack>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <FilterBar className="mb-0!">
            {TABS.map((t) => (
              <FilterChip key={t.id} active={t.id === current.id} href={t.id === 'stock' ? '/sns' : `/sns?tab=${t.id}`}>
                {t.label}
              </FilterChip>
            ))}
          </FilterBar>
          <span className="flex flex-wrap gap-3 text-xs">
            {current.links.map((l) => (
              <Link key={l.href} href={l.href}>{l.label}</Link>
            ))}
          </span>
        </div>

        {current.id === 'stock' && (
          <>
            {stockError && <p className="m-0 text-sm text-destructive">読めない: {stockError}</p>}
            {stock && (
              <>
                <Section title="チャネルごとの本数">
                  <DataTable columns={CHANNEL_COLUMNS} rows={channelRows} />
                </Section>
                <Section title="予約していない作品">
                  <DataTable columns={STOCK_COLUMNS} rows={stockRows} filter="作品・チャネルで絞り込む" emptyText="保管中の作品はない" />
                </Section>
              </>
            )}
            <UpcomingEvents domain="sns" limit={3} />
          </>
        )}

        {current.id === 'figures' && (
          <>
            {figures.errors.map((error) => <p key={error} className="m-0 text-sm text-destructive">{error}</p>)}
            <DataTable key="figures" columns={FIGURE_COLUMNS} rows={figureRows} filter="学習テーマで絞り込む" />
          </>
        )}

        {current.id === 'instagram' && (
          <>
            <p className="m-0 text-sm">投稿済み {num(ig.totalDone)} / {num(ig.total)}</p>
            <DataTable key="instagram" columns={IG_COLUMNS} rows={igRows} />
          </>
        )}

        {current.id === 'x' && <DataTable key="x" columns={X_COLUMNS} rows={xRows} filter="名前で絞り込む" />}

        {current.id === 'video' && (
          <>
            <DataTable key="video" columns={DERIVATIVE_COLUMNS} rows={derivativeRows} filter="動画の題名で絞り込む" emptyText="公開・予約されたものはまだない" />
            {join.legacyShorts.ok && (
              <p className="m-0 text-xs text-muted-foreground">
                以前のショート {join.legacyShorts.total} 本（公開 {join.legacyShorts.byStage.published ?? 0}・予約 {join.legacyShorts.byStage.scheduled ?? 0}・停止 {join.legacyShorts.byStage.retired ?? 0}）
              </p>
            )}
          </>
        )}
      </Stack>
    </>
  );
}
