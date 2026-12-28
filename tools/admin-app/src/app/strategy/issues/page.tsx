import Link from 'next/link';
import { DataTable, DetailList, DetailSheet, DetailText, ScreenTabs, StatusBadge, type DataTableColumn, type DataTableRow, type Tone, type UpTo5 } from '@/components/admin';
import { Section, Stack } from '@/components/layout';
import { PageHead } from '@/components/ui';
import { num, yen } from '@/lib/format';
import { loadIssueView, type CalendarMark, type DnRef, type ComparisonView, type IssueState, type LeafView, type MetricValue, type Stage } from '@/lib/issues';

export const dynamic = 'force-dynamic';

/**
 * /strategy/issues — 事業イシューマップ（人が見る画面・読み取り専用）。組み立ては lib/issues.ts、正本は config/issue-map.json。
 * 判定日はバックログのカード、KPI は事業レポートから引く。更新は weekly-review・monthly-review の段で行う。
 * 表は問いと状態だけにし、根拠・指標・文章は名前を押して開くシートに置く。
 */
const STATE: Record<IssueState, { label: string; tone: Tone }> = {
  seen: { label: '見えている', tone: 'good' },
  open: { label: '未検証', tone: 'warn' },
  unknown: { label: '判定不能', tone: 'neutral' },
  decided: { label: '決まっている', tone: 'good' },
  estimate: { label: '試算のみ', tone: 'warn' },
};
const MARK_CLASS: Record<CalendarMark, string> = {
  hot: 'text-primary',
  ok: 'text-primary',
  weak: 'text-amber-700 dark:text-amber-300',
  open: 'text-amber-700 dark:text-amber-300',
  zero: 'text-muted-foreground',
  prep: '',
  empty: 'text-muted-foreground',
};

const metricText = (m: MetricValue) => {
  if (m.value == null) return '未計測';
  return m.unit === '円' ? yen(m.value) : `${num(m.value)}${m.unit}`;
};
const todoHref = (id: string) => `/todo?f=backlog&id=${encodeURIComponent(id)}`;

function Dn({ dn }: { dn: DnRef }) {
  return (
    <span className="whitespace-nowrap">
      <Link href={todoHref(dn.id)} title={dn.title ?? undefined} className="font-mono">{dn.id}</Link>
      <span className="text-muted-foreground"> {dn.label}</span>
    </span>
  );
}

function Metric({ m }: { m: MetricValue }) {
  return (
    <span className="whitespace-nowrap">
      <span className="text-muted-foreground">{m.scope ? `${m.scope} ` : ''}{m.label} </span>
      <span className="font-medium tabular-nums">{metricText(m)}</span>
      {m.asOf && <span className="text-muted-foreground"> {m.asOf}</span>}
    </span>
  );
}

const LEAF_COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'question', label: '問い', wrap: true, sortable: false },
  { key: 'state', label: '状態' },
  { key: 'map', label: '掘り下げ', sortable: false },
];

function leafRow(leaf: LeafView): DataTableRow {
  const s = STATE[leaf.state];
  return {
    id: leaf.id,
    values: { question: leaf.question, state: s.label, map: leaf.map?.label ?? null },
    cells: {
      question: (
        <DetailSheet trigger={leaf.question} title={leaf.question} description={leaf.id}>
          <DetailText title="根拠" items={[leaf.evidence]} />
          <DetailText title="次の一手" items={[leaf.next]} />
          <DetailList
            items={[
              { label: '指標', value: leaf.metrics.length + leaf.proposed.length ? (
                <span className="flex flex-col gap-1">
                  {leaf.metrics.map((m) => <Metric key={m.key} m={m} />)}
                  {leaf.proposed.map((p) => <span key={p} className="text-muted-foreground">{p} 承認待ち</span>)}
                </span>
              ) : null },
              { label: 'カード', value: leaf.dns.length ? <span className="flex flex-col gap-1">{leaf.dns.map((d) => <Dn key={d.id} dn={d} />)}</span> : null },
              { label: '競合', value: leaf.competitors.length ? <span className="flex flex-col gap-1">{leaf.competitors.map((c) => <Link key={c.ref} href={c.href}>{c.label}</Link>)}</span> : null },
              { label: '閉じたカード', value: leaf.closedDns.join('・') },
            ]}
          />
        </DetailSheet>
      ),
      state: (
        <span className="flex flex-wrap gap-1">
          <StatusBadge tone={s.tone}>{s.label}</StatusBadge>
          {leaf.focus && <StatusBadge tone="info">今月の重点</StatusBadge>}
          {leaf.closedDns.length > 0 && <StatusBadge tone="warn">更新の番</StatusBadge>}
        </span>
      ),
      map: leaf.map ? <Link href={`/strategy/issues?map=${leaf.map.id}`}>{leaf.map.label}</Link> : '—',
    },
  };
}

const STAGE_COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'title', label: '段階', sortable: false },
  { key: 'claim', label: '言いたいこと', wrap: true, sortable: false },
];

function stageRow(stage: Stage, no: number, factValues: Record<string, MetricValue>): DataTableRow {
  const title = `${'①②③④'[no] ?? no + 1} ${stage.title}`;
  const claim = stage.claim ?? stage.lead ?? null;
  return {
    id: stage.title,
    values: { title, claim },
    cells: {
      title: (
        <DetailSheet trigger={title} title={title}>
          <DetailText title="前置き" items={[stage.lead]} />
          <DetailList
            items={(stage.facts ?? []).map((f) => {
              const live = f.metric ? factValues[f.metric] : null;
              return { label: f.label, value: live ? metricText(live) : f.value };
            })}
          />
          <DetailText title="言いたいこと" items={[stage.claim]} />
          <DetailText title="内訳" items={stage.subs ?? []} />
          {stage.checks?.map((c, i) => (
            <section key={c.hypothesis} className="flex flex-col gap-1">
              <h3 className="text-sm font-semibold">{i + 1}. {c.hypothesis}</h3>
              <span><StatusBadge tone={STATE[c.state].tone}>{STATE[c.state].label}</StatusBadge></span>
              <p className="m-0 text-muted-foreground">{c.evidence}</p>
              <p className="m-0">絵: {c.sketch}</p>
              <p className="m-0">白黒: {c.judge}</p>
            </section>
          ))}
          <DetailText title="示すこと" items={stage.implications ?? []} />
          <DetailText title="分岐" items={stage.forks ?? []} />
        </DetailSheet>
      ),
    },
  };
}

/** 列の数がマップごとに違う表。先頭の列と次の 4 列までを出し、あふれた列は先頭を押して開く */
function FreeTable({ columns, rows }: { columns: string[]; rows: string[][] }) {
  const shown = columns.slice(0, 5);
  return (
    <DataTable
      columns={shown.map((c, i) => ({ key: `c${i}`, label: c, wrap: true, sortable: false })) as UpTo5<DataTableColumn>}
      rows={rows.map((r) => ({
        id: r[0]!,
        values: Object.fromEntries(shown.map((_, i) => [`c${i}`, r[i] ?? null])),
        cells: columns.length > 5 ? {
          c0: (
            <DetailSheet trigger={r[0]} title={r[0]}>
              <DetailList items={columns.slice(1).map((c, i) => ({ label: c, value: r[i + 1] }))} />
            </DetailSheet>
          ),
        } : undefined,
      }))}
    />
  );
}

const comparisonTable = (c: ComparisonView) => <FreeTable columns={['', ...c.columns]} rows={c.rows.map((r) => [r.label, ...r.cells])} />;

const JUDGMENT_COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'when', label: '判定日' },
  { key: 'issues', label: '問い' },
  { key: 'picture', label: '白黒がつく絵', wrap: true },
  { key: 'kpi', label: 'KPI', wrap: true, sortable: false },
];
const RECEIPT_COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'month', label: '月' },
  { key: 'total', label: '受取', num: true },
  { key: 'gap', label: '目標との差', num: true },
];
const NOTE_COLUMNS: UpTo5<DataTableColumn> = [{ key: 'title', label: '気づき', wrap: true, sortable: false }];

export default async function IssuesPage({ searchParams }: { searchParams: Promise<{ map?: string }> }) {
  const { map } = await searchParams;
  const v = loadIssueView(map);
  const m = v.map;

  const judgmentRows: DataTableRow[] = v.judgments.map((j) => ({
    id: j.key,
    values: { when: j.timing[0]?.label ?? null, issues: j.issues.join('・'), picture: j.picture, kpi: null },
    cells: {
      when: (
        <span className="flex flex-col gap-0.5 text-xs">
          {j.timing.map((t) => (t.id ? <Dn key={t.id} dn={t} /> : <span key={t.label}>{t.label}</span>))}
          {j.due && <StatusBadge tone="warn" title={j.due}>更新の番</StatusBadge>}
        </span>
      ),
      kpi: <span className="flex flex-col gap-0.5 text-xs">{j.metrics.map((k) => <Metric key={k.key} m={k} />)}</span>,
    },
  }));
  const receiptRows: DataTableRow[] = (v.receipts?.rows ?? []).map((r) => ({
    id: r.month,
    values: { month: r.month, total: r.total, gap: r.gap },
    cells: {
      total: r.complete ? yen(r.total) : <span className="text-muted-foreground">{yen(r.total)}</span>,
      gap: r.gap == null ? '—' : <StatusBadge tone={r.gap >= 0 ? 'good' : 'warn'}>{`${r.gap >= 0 ? '+' : '−'}${yen(Math.abs(r.gap))}`}</StatusBadge>,
    },
  }));

  const calendarColumns = v.calendar
    ? ([
        { key: 'label', label: '資格', wrap: true, sortable: false },
        ...v.calendar.columns.map((c) => ({ key: c.id, wrap: true, sortable: false, label: c.label })),
      ] as UpTo5<DataTableColumn>)
    : null;
  const calendarRows: DataTableRow[] = (v.calendar?.rows ?? []).map((r) => ({
    id: r.id,
    values: { label: r.label, ...Object.fromEntries((v.calendar?.columns ?? []).map((c, i) => [c.id, r.cells[i]?.text ?? null])) },
    cells: {
      label:
        r.sub || r.receiptsYen != null ? (
          <DetailSheet trigger={r.label} title={r.label} description={r.sub ?? undefined}>
            <DetailList
              items={[
                { label: '累計の手取り', value: r.receiptsYen != null ? yen(r.receiptsYen) : null },
                { label: '商品', value: r.productCount ? `${r.productCount} 本` : null },
                { label: '1 本あたり', value: r.receiptsYen != null && r.productCount ? yen(Math.round(r.receiptsYen / r.productCount)) : null },
              ]}
            />
          </DetailSheet>
        ) : (
          r.label
        ),
      ...Object.fromEntries(
        (v.calendar?.columns ?? []).map((col, i) => {
          const c = r.cells[i];
          const head = c?.head || c?.text;
          return [
            col.id,
            c && head ? (
              <span className="flex flex-col items-start gap-0.5 text-xs">
                <DetailSheet trigger={<span className={`font-semibold ${MARK_CLASS[c.mark]}`}>{head}</span>} title={`${r.label}・${col.label}`} description={col.sub}>
                  <DetailText title="内容" items={[c.text]} />
                  <DetailList
                    items={[
                      { label: 'カード', value: c.dns.length ? <span className="flex flex-col gap-1">{c.dns.map((d) => <Dn key={d.id} dn={d} />)}</span> : null },
                      { label: '閉じたカード', value: c.closedDns.join('・') },
                    ]}
                  />
                </DetailSheet>
                {c.closedDns.length > 0 && <StatusBadge tone="warn">更新の番</StatusBadge>}
              </span>
            ) : null,
          ];
        }),
      ),
    },
  }));

  return (
    <>
      <PageHead title="イシューマップ" sub={`根拠の観測 ${m.asOf}・KPI ${v.period.startDate.slice(0, 7)}`} />
      <Stack gap="lg">
        <ScreenTabs
          tabs={v.maps.map((x) => ({ label: x.label, href: x.id === v.maps[0]?.id ? '/strategy/issues' : `/strategy/issues?map=${x.id}`, active: x.id === m.id }))}
        />
        <div className="flex flex-col gap-1">
          <p className="m-0 text-base font-semibold">{m.question}</p>
          <p className="m-0 flex flex-wrap gap-4 text-sm">
            <DetailSheet trigger={<span className="underline">前提と判断基準</span>} title={m.question}>
              <DetailText title="立場" items={[m.stance]} />
              <DetailText title="判断基準" items={m.criteria} />
              <DetailText title="分解の問い" items={[m.asks]} />
            </DetailSheet>
            {v.parent && <Link href={`/strategy/issues?map=${v.parent.mapId}`}>全体の {v.parent.issue} を掘り下げたマップ</Link>}
          </p>
        </div>

        {v.branches.map((b) => (
          <Section key={b.id} title={`${b.tag}: ${b.title}`}>
            <DataTable columns={LEAF_COLUMNS} rows={b.leaves.map(leafRow)} />
          </Section>
        ))}

        <Section title="判定日">
          <DataTable columns={JUDGMENT_COLUMNS} rows={judgmentRows} />
        </Section>

        {v.calendar && calendarColumns && (
          <Section title="資格 × 時期の地図">
            <DataTable columns={calendarColumns} rows={calendarRows} />
            {v.calendar.notes.length > 0 && (
              <p className="m-0 text-sm">
                <DetailSheet trigger={<span className="underline">地図の読み方</span>} title="地図の読み方">
                  <DetailText title="注記" items={v.calendar.notes} />
                </DetailSheet>
              </p>
            )}
          </Section>
        )}

        {v.comparison && <Section title={v.comparison.title}>{comparisonTable(v.comparison)}</Section>}

        {m.tables?.map((t) => (
          <Section key={t.title} title={t.title}>
            <FreeTable columns={t.columns} rows={t.rows} />
          </Section>
        ))}

        {v.receipts && (
          <Section title={`月の受取と目標 ${yen(v.receipts.targetYen)}`} note="薄い字は確定前の月を含む">
            <DataTable columns={RECEIPT_COLUMNS} rows={receiptRows} />
          </Section>
        )}

        <Section title="ストーリーライン">
          <DataTable columns={STAGE_COLUMNS} rows={m.storyline.map((s, i) => stageRow(s, i, v.factValues))} />
        </Section>

        {m.notes.length > 0 && (
          <Section title="分解して見えたこと">
            <DataTable
              columns={NOTE_COLUMNS}
              rows={m.notes.map((n) => ({
                id: n.title,
                values: { title: n.title },
                cells: {
                  title: (
                    <DetailSheet trigger={n.title} title={n.title}>
                      <DetailText title="内容" items={[n.body]} />
                    </DetailSheet>
                  ),
                },
              }))}
            />
          </Section>
        )}

        {v.proposed.length > 0 && (
          <Section title="承認待ちの KPI">
            <ul className="m-0 list-disc space-y-1 pl-5 text-sm">
              {v.proposed.map((p) => (
                <li key={p.id}>
                  <DetailSheet trigger={p.label} title={p.label}>
                    <DetailText title="理由" items={[p.why]} />
                  </DetailSheet>{' '}
                  <Link href={todoHref(p.dn)} className="font-mono text-xs">{p.dn}</Link>
                </li>
              ))}
            </ul>
          </Section>
        )}
      </Stack>
    </>
  );
}
