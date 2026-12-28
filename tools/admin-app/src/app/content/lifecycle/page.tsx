import Link from 'next/link';
import { DataTable, DetailSheet, DetailText, StatusBadge, type DataTableColumn, type DataTableRow } from '@/components/admin';
import { Stack } from '@/components/layout';
import { PageHead } from '@/components/ui';
import { allChannelLifecycles, totalsOf, STAGE_ORDER, LABELS, DESCRIPTIONS } from '@/lib/lifecycle';

export const dynamic = 'force-dynamic';

/**
 * /content/lifecycle — 全チャネルを「企画 → 下書き → 公開」の共通ステージで横断表示（read-only）。
 *
 * ステージ語彙と写像は scripts/lib/content-lifecycle.mjs（真実源）。各チャネルの
 * ネイティブ状態は書き換えず、ここは数えて並べるだけ。取得できなかったチャネルは
 * 0 件ではなく「未取得」と明示する（0 と検査不成立を同じ緑にしない）。
 */
export default async function LifecyclePage() {
  const rows = await allChannelLifecycles();
  const { counts } = totalsOf(rows);
  const columns: DataTableColumn[] = [
    { key: 'channel', label: 'チャネル' },
    ...STAGE_ORDER.map((s) => ({ key: s, label: <span title={DESCRIPTIONS[s]}>{LABELS[s]}</span>, num: true })),
    { key: 'unknown', label: '不明', num: true },
    { key: 'total', label: '計', num: true },
  ];
  const zero = <span className="text-muted-foreground">0</span>;
  const dash = <span className="text-muted-foreground">—</span>;
  const tableRows: DataTableRow[] = rows.map((r) => {
    const stageValues: Record<string, number | null> = {};
    const stageCells: Record<string, React.ReactNode> = {};
    for (const s of STAGE_ORDER) {
      const n = (r.counts as unknown as Record<string, number>)[s];
      stageValues[s] = r.ok ? (n ?? 0) : null;
      stageCells[s] = r.ok ? n?.toLocaleString() || zero : dash;
    }
    return {
      id: r.id,
      values: { channel: r.label, ...stageValues, unknown: r.ok ? (r.counts.unknown || 0) : null, total: r.ok ? r.total : null },
      cells: {
        channel: (
          <>
            <Link href={r.href}>{r.label}</Link>
            {!r.ok && <span className="ml-1.5"><StatusBadge tone="bad" title={r.reason ?? undefined}>未取得</StatusBadge></span>}
          </>
        ),
        ...stageCells,
        unknown: !r.ok ? dash : r.counts.unknown ? <StatusBadge tone="bad">{r.counts.unknown}</StatusBadge> : zero,
        total: r.ok ? r.total.toLocaleString() : dash,
      },
    };
  });
  const sum = counts as unknown as Record<string, number>;
  tableRows.push({
    id: 'total',
    values: {
      channel: '合計',
      ...Object.fromEntries(STAGE_ORDER.map((s) => [s, sum[s] ?? 0])),
      unknown: counts.unknown,
      total: rows.reduce((n, r) => n + (r.ok ? r.total : 0), 0),
    },
  });

  return (
    <>
      <PageHead title="コンテンツ ライフサイクル" />
      <Stack>
        <DataTable columns={columns} rows={tableRows} wide="チャネル×段階の 2 軸の比較" />
        <div>
          <DetailSheet trigger="段階の意味" title="段階の意味">
            <DetailText title="段階" items={[...STAGE_ORDER.map((s) => `${LABELS[s]}: ${DESCRIPTIONS[s]}`), '不明: どの段階にも当てはめられない']} />
          </DetailSheet>
        </div>
      </Stack>
    </>
  );
}
