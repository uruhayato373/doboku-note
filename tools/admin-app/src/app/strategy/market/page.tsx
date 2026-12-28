import { DetailList, DetailSheet, DetailText, StatusBadge, type Tone } from '@/components/admin';
import { ListView, Notice, type ListColumns, type ListRow } from '@/components/list-page';
import { Stack } from '@/components/layout';
import { PageHead } from '@/components/ui';
import SectionTabs from '@/components/SectionTabs';
import { loadMarketView, type ChannelCell, type MarketRow } from '@/lib/market';

export const dynamic = 'force-dynamic';

/**
 * /strategy/market — 展開の判断（人が見る画面）。展開する資格を決めるための値だけを 1 行に並べ、展開中を先に出す。
 *
 * 表は受験者数・買われる時期・自社の売上・混み具合（YouTube / note / ココナラの強い売り手の数）。
 * 自分で答案を組み立てる区分（経験記述・論文）と X / Instagram の追跡数は名前を押して開く。
 * 組み立ては scripts/lib/qualification-market.mjs（npm run qualification-market と同じ実装）。
 * 取得日・検索語・出典は正本と CLI が持つので出さない。正本の不整合と要対応は件数だけ出す。
 */
const PORTFOLIO_LABEL: Record<string, string> = { active: '展開中', candidate: '候補', declined: '見送り' };
const PORTFOLIO_TONE: Record<string, Tone> = { active: 'good', candidate: 'neutral', declined: 'info' };
const DENSITY_LABEL: Record<string, string> = { none: '無', low: '少', mid: '中', high: '多' };
const DENSITY_TONE: Record<string, Tone> = { none: 'good', low: 'neutral', mid: 'warn', high: 'bad' };

const md = (date: string) => {
  const [, m, d] = date.split('-').map(Number) as [number, number, number];
  return `${m}/${d}`;
};
const yen = (n: number | null | undefined) => (n == null ? '—' : n === 0 ? '¥0' : `¥${Math.round(n / 1000).toLocaleString('ja-JP')}k`);
/** 日付未発表の期間の文言を短くする（例: 2026年12月上旬〜2027年1月中旬の受験者に別途通知する日 → 12月上旬〜1月中旬）。 */
const shortWindow = (w: string) => w.replace(/の受験者に.*$/, '').replace(/\d{4}年/g, '');

const COLUMNS: ListColumns = [
  { key: 'label', label: '資格', wrap: true },
  { key: 'examinees', label: '受験者', num: true },
  { key: 'buy', label: '買われる時期', sortable: false },
  { key: 'sales', label: '売上', num: true },
  { key: 'density', label: '混み具合', sortable: false },
];

/** 初期の並びは受験者数の多い順。列見出しで並べ替えられる。 */
export default async function MarketPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view } = await searchParams;
  const data = loadMarketView();
  const rows = [...data.rows].sort((a, b) => (b.composeExaminees ?? -1) - (a.composeExaminees ?? -1));

  return (
    <>
      <PageHead title="展開の判断" />
      <SectionTabs set="market" current="/strategy/market" />
      <Stack>
        {data.errors.length > 0 && (
          <Notice tone="bad" label="確認できない">正本の不整合が {data.errors.length} 件あります</Notice>
        )}
        <ListView
          href={(v) => `/strategy/market?view=${v}`}
          view={view}
          model={{
            columns: COLUMNS,
            rows: rows.map((r) => toRow(r, data.formatTypes)),
            views: [...Object.entries(PORTFOLIO_LABEL).map(([id, label]) => ({ id, label })), { id: 'todo', label: '未調査あり' }],
            search: '資格名で絞り込む',
          }}
        />
      </Stack>
    </>
  );
}

function Density({ cell }: { cell: ChannelCell | undefined }) {
  if (!cell?.density) return <span className="text-muted-foreground">—</span>;
  const top = cell.top?.[0]?.name;
  const tip = [top ? `最大: ${top}` : '', cell.partial ? '専用の検索語が未取得（汎用の検索結果から数えた下限）' : ''].filter(Boolean).join(' / ');
  return (
    <span title={tip || undefined}>
      <StatusBadge tone={DENSITY_TONE[cell.density]}>{DENSITY_LABEL[cell.density]}</StatusBadge> <span className="text-muted-foreground">{cell.strong}{cell.partial ? '*' : ''}</span>
    </span>
  );
}

function toRow(r: MarketRow, formatTypes: Record<string, string>): ListRow {
  const compose = r.stages.filter((s) => s.compose);
  const typeText = (types: string[]) => types.map((t) => formatTypes[t] ?? t).join('・');
  const composeText =
    compose.length === 0
      ? `なし（${r.stages.map((s) => typeText(s.types)).join(' / ') || '未登録'}）`
      : compose.map((s) => `${s.label} ${typeText(s.types)}`).join(' / ');
  const buys = compose.map((s) => ({ key: s.key, text: s.buy ? `${md(s.buy.from)}〜${md(s.buy.to)}` : s.examWindow ? shortWindow(s.examWindow) : '—' }));
  return {
    id: r.id,
    views: [r.portfolio, ...(r.actions.length ? ['todo'] : [])],
    values: { label: r.label, examinees: r.composeExaminees, buy: buys.map((b) => b.text).join(' / ') || '—', sales: r.salesYen, density: null },
    cells: {
      label: (
        <DetailSheet trigger={r.label} title={r.label}>
          <DetailList
            items={[
              { label: '状態', value: <StatusBadge tone={PORTFOLIO_TONE[r.portfolio] ?? 'info'}>{PORTFOLIO_LABEL[r.portfolio] ?? r.portfolio}</StatusBadge> },
              { label: '自分で書く区分', value: composeText },
              { label: 'X の追跡', value: r.channels.x.tracked.length || '—' },
              { label: 'IG の追跡', value: r.channels.ig.tracked.length || '—' },
            ]}
          />
          <DetailText title="未調査・未確認" items={r.actions} />
        </DetailSheet>
      ),
      examinees: r.composeExaminees != null ? `${r.composeExaminees.toLocaleString('ja-JP')}人` : '—',
      buy: (
        <div className="text-xs">
          {buys.length ? buys.map((b) => <div key={b.key}>{b.text}</div>) : '—'}
        </div>
      ),
      sales: yen(r.salesYen),
      density: (
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
          {([['YouTube', r.channels.youtube], ['note', r.channels.note], ['ココナラ', r.channels.coconala]] as const).map(([name, cell]) => (
            <span key={name} className="inline-flex items-center gap-1 whitespace-nowrap">
              <span className="text-muted-foreground">{name}</span>
              <Density cell={cell} />
            </span>
          ))}
        </div>
      ),
    },
  };
}
