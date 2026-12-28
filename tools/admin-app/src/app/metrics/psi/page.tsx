import { DetailList, DetailSheet, StatusBadge, type Tone } from '@/components/admin';
import { ListView, type ListColumns, type ListRow } from '@/components/list-page';
import { Freshness, PageHead, SnapshotPicker } from '@/components/ui';
import {
  latestSnapshot,
  listSnapshots,
  readJsonFile,
  snapshotByFile,
  type SnapshotFile,
} from '@/lib/snapshots';
import { ATTENTION } from '@/lib/list-view';
import { pageTitleOf } from '@/lib/page-titles';
import { findRepoRoot } from '@/lib/repo-root';
import { buildPsiReport, fieldVerdict } from '../../../../../../scripts/lib/psi-report.mjs';
import { readDataset } from '../../../../../../scripts/lib/dataset-io.mjs';

export const dynamic = 'force-dynamic';

interface PsiResult {
  url: string;
  strategy: 'mobile' | 'desktop' | string;
  scores?: { performance?: number; accessibility?: number; best_practices?: number; seo?: number };
  lab_data?: { LCP_ms?: number; CLS?: number; TBT_ms?: number };
  field_data?: unknown;
  error?: string;
}
interface PsiBatch {
  generated_at?: string;
  results?: PsiResult[];
}

/** スコアを色バッジで（90+緑 / 50-89橙 / <50赤）。 */
function ScoreBadge({ v }: { v?: number }) {
  if (v == null) return <span className="text-muted-foreground">—</span>;
  const tone = v >= 90 ? 'good' : v >= 50 ? 'warn' : 'bad';
  return <StatusBadge tone={tone}>{v}</StatusBadge>;
}

const ms = (v: number | undefined) => (v == null ? null : `${(v / 1000).toFixed(1)}秒`);

const COLUMNS: ListColumns = [
  { key: 'page', label: 'ページ', wrap: true },
  { key: 'perfM', label: '性能（スマホ）', num: true },
  { key: 'perfD', label: '性能（PC）', num: true },
  { key: 'lcpM', label: '表示まで（スマホ）', num: true },
  { key: 'state', label: '状態' },
];

const METRIC: Record<string, string> = { LCP: '表示の遅さ', INP: '反応の遅さ', CLS: '画面のずれ', performance: '性能' };

type Item = { url: string; strategy: string; severity: string; fieldState: string; fieldBad: string[]; labIssues: string[]; regressions: { metric: string }[] };

function detail(label: string, r: PsiResult | undefined) {
  const s = r?.scores;
  const lab = r?.lab_data;
  return [
    { label: `${label} 性能`, value: s?.performance },
    { label: `${label} SEO`, value: s?.seo },
    { label: `${label} 使いやすさ`, value: s?.accessibility },
    { label: `${label} 作法`, value: s?.best_practices },
    { label: `${label} 表示まで`, value: ms(lab?.LCP_ms) },
    { label: `${label} 画面のずれ`, value: lab?.CLS?.toFixed(3) },
    { label: `${label} 操作の待ち`, value: lab?.TBT_ms == null ? null : `${Math.round(lab.TBT_ms)}ms` },
  ];
}

export default async function PsiPage({
  searchParams,
}: {
  searchParams: Promise<{ snapshot?: string; view?: string }>;
}) {
  const sp = await searchParams;
  const history = listSnapshots('psi.batch');
  const snap: SnapshotFile | null = sp.snapshot
    ? snapshotByFile('psi.batch', sp.snapshot)
    : latestSnapshot('psi.batch');
  const batch = snap ? readJsonFile<PsiBatch>(snap.abs) : null;
  // CI は 1 回の計測をスマホと PC の 2 ファイルに分けて書く。選んだ記録に無い側は、同じ日の記録から補う
  const day = snap?.stamp.slice(0, 10);
  const sameDay = history.filter((h) => h.stamp.slice(0, 10) === day && h.file !== snap?.file).flatMap((h) => readJsonFile<PsiBatch>(h.abs)?.results ?? []);
  const own = batch?.results ?? [];
  const results = [...sameDay.filter((r) => !own.some((o) => o.strategy === r.strategy)), ...own];

  // URL 単位に mobile/desktop を pivot。
  const byUrl = new Map<string, { mobile?: PsiResult; desktop?: PsiResult }>();
  for (const r of results) {
    const e = byUrl.get(r.url) ?? {};
    if (r.strategy === 'mobile') e.mobile = r;
    else if (r.strategy === 'desktop') e.desktop = r;
    byUrl.set(r.url, e);
  }
  const sorted = [...byUrl.entries()].sort((a, b) => {
    const pa = a[1].mobile?.scores?.performance ?? 999;
    const pb = b[1].mobile?.scores?.performance ?? 999;
    return pa - pb; // 性能の低い（要改善）順
  });

  // 判定は週次の報告（report-psi-regression）と同じ。選んだ記録の日までの計測を渡す
  const batches = history
    .filter((h) => !day || h.stamp.slice(0, 10) <= day)
    .reverse()
    .map((h) => ({ file: h.file, results: readJsonFile<PsiBatch>(h.abs)?.results ?? [] }));
  const thresholds = (readDataset(findRepoRoot(), 'config.psi-config') as { thresholds?: unknown }).thresholds;
  const items = (buildPsiReport({ batches, thresholds }) as { items: Item[] }).items;

  const title = pageTitleOf();
  const rows = sorted.map(([url, e]): ListRow => {
    const m = e.mobile;
    const d = e.desktop;
    const found = items.filter((i) => i.url === url);
    // 実ユーザーの値が悪いか、前より悪くなったページが要対応。目標線を超えただけは改善の余地（config.psi-config）
    const bad = found.some((i) => i.fieldState === 'bad' || i.regressions.length > 0);
    // 要対応の理由（どの端末の何が悪いか）
    const why = [...new Set(found.flatMap((i) => (i.fieldState === 'bad' ? i.fieldBad : i.regressions.map((g) => g.metric)).map((k) => `${i.strategy === 'mobile' ? 'スマホ' : 'PC'}の${METRIC[k] ?? k}${i.fieldState === 'bad' ? '' : 'が悪化'}`)))];
    const state = m?.error || d?.error ? '測れなかった' : bad ? why.join('・') : found.length ? '改善の余地' : '目標内';
    const tone: Tone = bad ? 'bad' : state === '目標内' ? 'good' : 'warn';
    const name = title(url);
    const lcp = m?.lab_data?.LCP_ms;
    return {
      id: url,
      views: [...(bad ? [ATTENTION] : []), ...(!bad && found.length ? ['room'] : [])],
      values: { page: name, perfM: m?.scores?.performance ?? null, perfD: d?.scores?.performance ?? null, lcpM: lcp ?? null, state },
      cells: {
        page: (
          <DetailSheet trigger={name} title={name} description={url}>
            <DetailList
              items={[
                { label: 'ページ', value: <a href={url} target="_blank" rel="noreferrer">開く</a> },
                { label: '要対応の理由', value: why.join('・') },
                ...detail('スマホ', m),
                ...detail('PC', d),
              ]}
            />
          </DetailSheet>
        ),
        perfM: <ScoreBadge v={m?.scores?.performance} />,
        perfD: <ScoreBadge v={d?.scores?.performance} />,
        lcpM: ms(lcp) ?? '—',
        state: <StatusBadge tone={tone}>{state}</StatusBadge>,
      },
    };
  });

  const noField = results.filter((r) => !r.error && fieldVerdict(r.field_data).state === 'unknown').length;
  const problems = [
    !results.length && '計測の記録が無い',
    noField > 0 && `実ユーザーの値が無い計測が ${noField}/${results.length} 件（実害は判定できない）`,
  ].filter((x): x is string => Boolean(x));

  return (
    <>
      <PageHead title="表示速度（PSI）" />
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <SnapshotPicker basePath="/metrics/psi" files={history} current={snap?.file ?? ''} />
        <Freshness snapshot={snap} />
      </div>
      <ListView
        href={(v) => `/metrics/psi?${new URLSearchParams({ ...(sp.snapshot ? { snapshot: sp.snapshot } : {}), view: v })}`}
        view={sp.view}
        model={{
          columns: COLUMNS,
          rows,
          views: [{ id: 'room', label: '改善の余地' }],
          attention: { checked: `${rows.length} ページで、実ユーザーの不良と悪化は見つからなかった`, problems },
          search: 'ページ名で絞り込む',
        }}
      />
    </>
  );
}
