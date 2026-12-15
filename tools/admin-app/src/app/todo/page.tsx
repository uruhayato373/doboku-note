import Link from 'next/link';
import { redirect } from 'next/navigation';
import { splitNumbered, splitTodoBody } from '@/lib/todo-body';
import { DataTable, DetailList, DetailSheet, Facet, FacetHead, FacetShell, PanelCard, StatusBadge, TableBody, TableCell, TableFrame, TableHead, TableHeader, TableRow, type DataTableColumn, type DataTableRow, type FacetItem, type Tone } from '@/components/admin';
import { PageHead } from '@/components/ui';
import { MonthlyReviewPlan } from '@/components/MonthlyReviewPlan';
import { renderMarkdown } from '@/lib/markdown';
import { projectRefsByBacklogId } from '@/lib/project';
import CopyButton from '@/components/CopyButton';
import {
  todoBoard,
  readBacklogStatus,
  backlogIndex,
  visibleTodoCards,
  KIND_ORDER,
  type TodoCard,
  type Tier,
  type TodoStatus,
  type BacklogRef,
} from '@/lib/todo';
import { todayJst } from '../../../../../scripts/lib/jst-date.mjs';

export const dynamic = 'force-dynamic';

/**
 * TODO は読み取り専用。backlog はタスクマスタ、monthly は [時期:] が今月を含むカード（backlog と同じ表）、
 * weekly は weekly.md の表の各行。annual は /plan/roadmap へ転送する（年間は [時期:] で描く）。
 */

type Query = { f?: string; t?: string; k?: string; id?: string };
type TierKey = Tier | 'none';

const TIERS: { key: TierKey; label: string }[] = [
  { key: 'high', label: '高' },
  { key: 'mid', label: '中' },
  { key: 'low', label: '低' },
  { key: 'hold', label: '判断待ち' },
  { key: 'none', label: '未設定' },
];

const tierKey = (card: TodoCard): TierKey => card.tier ?? 'none';
const tierLabel = (card: TodoCard) => TIERS.find((tier) => tier.key === tierKey(card))?.label ?? '未設定';

function vscodeLink(abs: string, line: number): string {
  return 'vscode://file/' + abs.replace(/\\/g, '/') + ':' + line;
}

function href(q: Query, patch: Partial<Query>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...q, ...patch })) if (value) params.set(key, value);
  const search = params.toString();
  return search ? '/todo?' + search : '/todo';
}

function countBy(cards: TodoCard[], pick: (card: TodoCard) => string | null): Map<string, number> {
  const counts = new Map<string, number>();
  for (const card of cards) {
    const key = pick(card);
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

/** facet 1 つ分の項目（先頭に「すべて」）。 */
function facetItems(
  now: Query,
  param: keyof Query,
  active: string | null,
  total: number,
  items: { key: string; label: string; count: number; dot?: string }[],
): FacetItem[] {
  return [
    { key: '__all', label: 'すべて', count: total, href: href(now, { [param]: undefined }), active: !active },
    ...items.map((item) => ({
      key: item.key,
      label: item.dot ? <><span className={'tier-dot ' + item.dot} /> {item.label}</> : item.label,
      count: item.count,
      href: href(now, { [param]: item.key }),
      active: active === item.key,
    })),
  ];
}

/** 本文を「要約・起点・やること・完了条件」の見出し付きで出す。ラベルが無いカードは全文をそのまま出す。 */
function BodySections({ body }: { body: string }) {
  if (!body) return null;
  const { summary, sections, rest } = splitTodoBody(body);
  return (
    <>
      {summary ? <p className="text-base font-medium leading-relaxed">{summary}</p> : null}
      {sections.map(({ label, text }) => {
        const steps = label === 'やること' ? splitNumbered(text) : null;
        return (
          <section key={label}>
            <h3 className="mb-1 text-sm font-semibold">{label}</h3>
            {steps ? (
              <ol className="list-decimal space-y-1 pl-5 leading-relaxed">
                {steps.map((t) => <li key={t}>{t}</li>)}
              </ol>
            ) : (
              <div className="md-prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(text) }} />
            )}
          </section>
        );
      })}
      {rest ? (
        <section>
          {summary || sections.length ? <h3 className="mb-1 text-sm font-semibold">補足</h3> : <h3 className="mb-1 text-sm font-semibold">詳細</h3>}
          <div className="md-prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(rest) }} />
        </section>
      ) : null}
    </>
  );
}

function TaskLink({ card, docRefs }: { card: TodoCard; docRefs?: { slug: string; title: string }[] }) {
  const prompt = buildPrompt(card);
  return (
    <DetailSheet trigger={card.title} title={card.title} description={card.id ?? undefined}>
      <DetailList
        items={[
          { label: '再開条件', value: card.wait ? card.wait + '待ち／' + card.resume : null },
          { label: '実行中', value: card.wip && card.claim ? <ClaimInfo claim={card.claim} /> : null },
          { label: 'Codex', value: card.codex ? 'バルク処理向き' : null },
          { label: '実装計画', value: card.planPath ? <Link href={planHref(card.planPath)}>開く</Link> : null },
          { label: '関連文書', value: docRefs?.length ? <DocRefs refs={docRefs} /> : null },
          { label: '場所', value: <a href={vscodeLink(card.abs, card.line)}>{card.path}:{card.line}</a> },
        ]}
      />
      <BodySections body={card.body} />
      <details>
        <summary className="cursor-pointer text-sm font-semibold">エージェント用 prompt</summary>
        <pre className="mono todo-prompt-pre mt-2">{prompt}</pre>
        <CopyButton text={prompt} />
      </details>
    </DetailSheet>
  );
}

function DueBadge({ due }: { due: string | null }) {
  if (!due) return <span className="text-muted-foreground">—</span>;
  const today = todayJst();
  const tone: Tone = due < today ? 'bad' : due === today ? 'warn' : 'neutral';
  return <StatusBadge tone={tone}>{due}</StatusBadge>;
}

/**
 * 実行状態（deriveStatus の出力）の表示。UI は導出結果を出すだけで、状態を新台帳に持たない。
 */
const STATUS_LABEL: Record<TodoStatus, string> = {
  BLOCKED: '条件待ち',
  IN_PROGRESS: '進行中',
  THIS_WEEK: '今週',
  THIS_MONTH: '今月',
  PLANNED: '計画あり',
  BACKLOG: '未着手',
};
const STATUS_TONE: Record<TodoStatus, Tone> = {
  BLOCKED: 'neutral',
  IN_PROGRESS: 'warn',
  THIS_WEEK: 'good',
  THIS_MONTH: 'good',
  PLANNED: 'neutral',
  BACKLOG: 'neutral',
};
function LifecycleStatusBadge({ status }: { status: TodoStatus | null }) {
  if (!status) return <span className="text-muted-foreground">—</span>;
  return <StatusBadge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</StatusBadge>;
}

/** claim中の owner・経過時間。経過はサーバレンダ時点のスナップショット（表示専用・記録には使わない）。 */
function ClaimInfo({ claim }: { claim: TodoCard['claim'] }) {
  if (!claim) return null;
  const startedMs = Date.parse(claim.startedAt);
  const minutes = Number.isFinite(startedMs) ? Math.round((Date.now() - startedMs) / 60000) : null;
  const elapsed = minutes == null ? null : minutes >= 60 ? `${Math.round(minutes / 60)}時間` : `${minutes}分`;
  return (
    <div className="text-muted-foreground todo-claim-info">
      claim: {claim.owner}{elapsed ? `・${elapsed}経過` : ''}
    </div>
  );
}

/** .claude/plans/ の実装契約パスを /plans/[...path] ビューアの URL へ変換する（.md 拡張子は落とす）。 */
function planHref(planPath: string): string {
  const rel = planPath.replace(/^\.claude\/plans\//, '').replace(/\.md$/, '');
  return '/plans/' + rel.split('/').map(encodeURIComponent).join('/');
}

/** 台帳結線（backlogIndex ジョイン）。id はあるが台帳に無ければ drift（カード削除後の消し忘れ等）。 */
function BacklogJoinInfo({ id, index }: { id: string | null; index: Map<string, BacklogRef> }) {
  if (!id) return null;
  const ref = index.get(id);
  if (!ref) return <StatusBadge tone="bad">台帳なし</StatusBadge>;
  return (
    <span className="text-muted-foreground todo-plan-join">
      <span className={'tier-dot ' + ref.tier} /> {ref.title}
      {ref.due ? <> ・期日 {ref.due}</> : null}
    </span>
  );
}

/** Claude Code 実行者向け prompt テンプレ（コピーまで。実行はしない）。 */
function buildPrompt(card: TodoCard): string {
  const cardId = card.id ?? '<DN-####>';
  return [
    `カードID: ${cardId}（${card.path}:${card.line}）`,
    `タスク: ${card.title}`,
    `実装契約: ${card.planPath ?? 'plan無し（単純タスク）'}`,
    `ブランチ: ${card.claim?.branch ?? 'develop'}`,
    '実行者とセッション名を設定し、進行中や条件待ちの案件は着手せず状況を確認する。',
    card.wait ? '再開条件 ' + card.resume : '',
    `着手前: npm run backlog -- claim ${cardId} --owner <担当> --session <セッション名> --commit`,
    `検証: ${card.verify ?? 'カード本文の完了条件に従う'}`,
    `完了: npm run backlog -- done ${cardId} --owner <担当> --session <セッション名> --verify <検証結果> --confirm-conditions --commit${card.kind === '不具合' ? ' --prevention gate:…|memory:…|doc:…|none:理由' : ''}`,
    '停止条件: 外部公開・課金・削除・deploy・破壊的操作はユーザー承認を得るまで実行しない',
  ].join('\n');
}

/**
 * このタスクを参照している恒久文書（`docs/**` の `DN-####`）。
 *
 * docs → TODO の片方向だけだと「この戦略はどのタスクで動くのか」は追えても、
 * 「このタスクは何を根拠に立っているのか」が追えない。**往復できることが要件**。
 * この往復を固定する自動テストは今は無い（以前の e2e は撤去済み）。
 */
function DocRefs({ refs }: { refs?: { slug: string; title: string }[] }) {
  if (!refs?.length) return null;
  return (
    <>
      {refs.map((ref) => (
        <Link className="todo-doc-ref" href={`/docs/${ref.slug}`} key={ref.slug} title={ref.title}>
          {ref.title}
        </Link>
      ))}
    </>
  );
}

function BacklogTable({
  cards,
  focusId,
  docRefs,
}: {
  cards: TodoCard[];
  focusId?: string;
  docRefs: Map<string, { slug: string; title: string }[]>;
}) {
  if (!cards.length) return <p className="text-sm">該当するタスクはありません</p>;
  return (
    <TableFrame tableClassName="min-w-[680px]">
      <TableHeader>
        <TableRow>
          <TableHead className="w-[74px]">優先</TableHead>
          <TableHead>タスク</TableHead>
          <TableHead className="w-[86px] max-[900px]:hidden">種類</TableHead>
          <TableHead className="w-28 max-[900px]:hidden">期日</TableHead>
          <TableHead className="w-[116px] max-[900px]:hidden">状態</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody className="[&_td]:align-top">
        {cards.map((card) => (
          <TableRow
            key={card.path + card.line}
            id={card.id ?? undefined}
            className={[
              card.wip ? 'is-wip' : '',
              card.id === focusId ? 'todo-card-hit' : '',
            ].filter(Boolean).join(' ') || undefined}
          >
            <TableCell>
              <span className="todo-priority">
                <span className={'tier-dot ' + tierKey(card)} />
                {tierLabel(card)}
              </span>
            </TableCell>
            <TableCell className="whitespace-normal min-w-0 [overflow-wrap:anywhere]">
              <TaskLink card={card} docRefs={card.id ? docRefs.get(card.id) : undefined} />
              {splitTodoBody(card.body).summary ? (
                <p className="m-0 mt-0.5 text-xs text-muted-foreground">{splitTodoBody(card.body).summary}</p>
              ) : null}
              <div className="todo-task-meta">
                {card.id ? <span className="todo-id">{card.id}</span> : null}
                {card.wip ? <StatusBadge tone="warn">進行中</StatusBadge> : null}
              </div>
            </TableCell>
            <TableCell className="max-[900px]:hidden">{card.kind ? <StatusBadge tone="info">{card.kind}</StatusBadge> : <span className="text-muted-foreground">—</span>}</TableCell>
            <TableCell className="max-[900px]:hidden"><DueBadge due={card.due} /></TableCell>
            <TableCell className="max-[900px]:hidden"><LifecycleStatusBadge status={card.lifecycleStatus} /></TableCell>
          </TableRow>
        ))}
      </TableBody>
    </TableFrame>
  );
}

/** 計画項目の状態ラベルとトーン（値と StatusBadge の両方がこれを使う）。 */
function planStatus(card: TodoCard): { status: string; tone: Tone } {
  const raw = card.status || '';
  const status = card.complete
    ? '完了'
    : /ユーザー.*待ち|手動待ち/.test(raw)
      ? '手動待ち'
      : /待ち|保留/.test(raw)
        ? '待ち'
        : /進行|着手中/.test(raw)
          ? '進行中'
          : /未着手/.test(raw)
            ? '未着手'
            : '計画';
  const tone: Tone = card.complete ? 'good' : /待ち|保留/.test(status) ? 'warn' : /進行|着手/.test(status) ? 'info' : 'neutral';
  return { status, tone };
}

function PlanTable({
  cards,
  annual = false,
  backlogRefs,
}: {
  cards: TodoCard[];
  annual?: boolean;
  /** weekly/monthly のみ: backlogIndex() の join 結果（台帳の title/tier/due・drift 検出）。 */
  backlogRefs?: Map<string, BacklogRef>;
}) {
  if (!cards.length) return <p className="text-sm">計画項目がありません</p>;
  const ordered = annual ? cards : [...cards].sort((a, b) => Number(a.complete) - Number(b.complete));
  const hasOwner = !annual && cards.some((card) => card.owner);
  const columns: DataTableColumn[] = [
    ...(!annual ? [{ key: 'section', label: '区分', wrap: true }] : []),
    { key: 'title', label: annual ? '時期・テーマ' : '実行項目', wrap: true },
    ...(!annual ? [{ key: 'status', label: '状態' }] : []),
    ...(hasOwner ? [{ key: 'owner', label: '担当' }] : []),
  ];
  const rows: DataTableRow[] = ordered.map((card) => {
    const { status, tone } = planStatus(card);
    return {
      id: card.path + card.line,
      values: { section: card.section ?? card.fileLabel, title: card.title, status, owner: card.owner ?? null },
      cells: {
        title: (
          <div className="min-w-0 [overflow-wrap:anywhere]">
            <TaskLink card={card} />
            {card.id ? <span className="todo-id">{card.id}</span> : null}
            {backlogRefs ? <BacklogJoinInfo id={card.id} index={backlogRefs} /> : null}
          </div>
        ),
        status: <StatusBadge tone={tone}>{status}</StatusBadge>,
        owner: card.owner ?? <span className="text-muted-foreground">—</span>,
      },
    };
  });
  return <DataTable columns={columns} rows={rows} pageSize={100} filter={rows.length > 30 ? '区分・項目で絞り込む' : undefined} />;
}

type QueueRow = { id: string; title: string; due?: string | null; wait?: string | null; resume?: string | null };

function TodayPanel() {
  const s = readBacklogStatus();
  if (!s) return <PanelCard title="今日判断すること"><p>台帳または履歴を読み込めません。集計を停止しました。</p></PanelCard>;
  const f = s.flow;
  const rows = (items: QueueRow[]) => (
    <ul className="space-y-1">
      {items.map(c => (
        <li key={c.id}>
          <Link className="underline underline-offset-2" href={href({}, { f: 'backlog', id: c.id }) + '#' + c.id}>
            {c.due ? c.due + '　' : ''}{c.id}　{c.title}
          </Link>
          {c.wait ? <span className="text-muted-foreground">（{c.wait}待ち／{c.resume}）</span> : null}
        </li>
      ))}
    </ul>
  );
  const groups: [string, QueueRow[]][] = [
    ['期限超過 ' + s.overdue + '件と今後7日間', s.due], ['優先度の高い不具合', s.critical],
    ['進行中 ' + s.wip.length + '/' + s.limit, s.wip], ['条件待ち', s.waiting], ['着手可能で起票から30日超', s.aged],
  ];
  return (
    <PanelCard title="今日判断すること" className="mb-3">
      <div className="space-y-3 text-sm">
        {s.decisions.length ? rows(s.decisions) : <p>今日判断できる案件はありません。</p>}
        <div className="grid gap-2 md:grid-cols-2">
          {groups.map(([name, items]) => (
            <details key={name}>
              <summary className="cursor-pointer font-medium">{name}（{items.length}件）</summary>
              {rows(items)}
            </details>
          ))}
          <details>
            <summary className="cursor-pointer font-medium">効果判定待ち（{s.effects.pending.length}件）</summary>
            {s.effects.pending.map((c: QueueRow) => <p key={c.id}>{c.due}　{c.id}　{c.title}</p>)}
          </details>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {s.today} 時点で着手可 {s.ready}件。直近28日間の実装記録 {f.implemented}件、整理 {f.cleanup}件、統合 {f.merged}件、
          見送り {f.dropped}件、再発 {f.reopened}件、旧完了（分類なし） {f.unclassified}件。
          期間内起票の実装率は{f.completionRate == null ? '集計不可（起票日の不足または対象なし）' : f.completionRate + '%'}。
        </p>
      </div>
    </PanelCard>
  );
}

export default async function TodoPage({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  // 年間は /plan/roadmap（[時期:] で描く）が唯一の画面。annual.md のタブは持たない
  if (query.f === 'annual') redirect('/plan/roadmap');
  const board = todoBoard();
  const layer = board.files.some((file) => file.id === query.f) ? query.f! : 'backlog';
  const meta = board.files.find((file) => file.id === layer);
  const layerCards = board.items.filter((item) => item.file === layer);
  const displayedLayerCards = visibleTodoCards(layerCards, layer);
  const isBacklog = layer === 'backlog';
  // 月間は [時期:] が今月を含むカード（backlog の写し）なので、バックログと同じ表で出す
  const isCardList = isBacklog || layer === 'monthly';

  const tier = isBacklog && TIERS.some((item) => item.key === query.t) ? query.t as TierKey : null;
  const kind = isBacklog && query.k && layerCards.some((card) => card.kind === query.k) ? query.k : null;

  const byTier = (cards: TodoCard[]) => tier ? cards.filter((card) => tierKey(card) === tier) : cards;
  const byKind = (cards: TodoCard[]) => kind ? cards.filter((card) => card.kind === kind) : cards;
  const tierScope = byKind(layerCards);
  const kindScope = byTier(layerCards);
  const visible = byTier(tierScope);

  // 逆方向の結線: このタスクを参照している docs 文書（backlog 層でだけ引く）
  const docRefs = isCardList ? projectRefsByBacklogId() : new Map<string, { slug: string; title: string }[]>();

  // weekly は本文を複製せず ID で backlog を参照するので、表示側で join する
  // （月間はカードそのものを出すので join 不要。annual は画面を持たない）。
  const backlogRefs = layer === 'weekly' ? backlogIndex() : undefined;

  const tierCounts = countBy(tierScope, tierKey);
  const kindCounts = countBy(kindScope, (card) => card.kind);
  const kindKeys = [
    ...KIND_ORDER.filter((key) => kindCounts.has(key)),
    ...[...kindCounts.keys()].filter((key) => !KIND_ORDER.includes(key)).sort(),
  ];
  const now: Query = { t: tier ?? undefined, k: kind ?? undefined };

  const activeCount = layerCards.filter((card) => !card.complete).length;
  const completeCount = layerCards.length - activeCount;
  const completedAreHidden = displayedLayerCards.length !== layerCards.length;
  const sub = isBacklog
    ? `${visible.length} / ${layerCards.length}件を表示`
    : layer === 'monthly'
      ? `${board.month.slice(0, 4)}年${Number(board.month.slice(5))}月 · ${layerCards.length}件`
    : `未完了 ${activeCount}件${completeCount && !completedAreHidden ? ` / 完了 ${completeCount}件` : ''}`;

  const main = isCardList ? (
    <BacklogTable cards={isBacklog ? visible : displayedLayerCards} focusId={query.id} docRefs={docRefs} />
  ) : (
    <PlanTable cards={displayedLayerCards} annual={layer === 'annual'} backlogRefs={backlogRefs} />
  );
  const rail = isBacklog && (
    <>
      <FacetHead clearHref={tier || kind ? '/todo' : null} />
      <Facet
        title="優先度"
        items={facetItems(
          now,
          't',
          tier,
          tierScope.length,
          TIERS.filter((item) => tierCounts.has(item.key) || tier === item.key).map((item) => ({
            key: item.key,
            label: item.label,
            count: tierCounts.get(item.key) ?? 0,
            dot: item.key,
          })),
        )}
      />
      <Facet
        title="種類"
        items={facetItems(now, 'k', kind, kindScope.length, kindKeys.map((key) => ({ key, label: key, count: kindCounts.get(key) ?? 0 })))}
      />
    </>
  );

  return (
    <>
      <PageHead title={meta?.label ?? 'TODO'} sub={sub} />

      {layer === 'monthly' && meta?.notes ? (
        <PanelCard title="今月の成果目標" className="mb-3">
          <div className="md-prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(meta.notes) }} />
        </PanelCard>
      ) : null}
      {layer === 'monthly' ? <MonthlyReviewPlan /> : null}

      {isBacklog ? <TodayPanel /> : null}
      {isBacklog ? <FacetShell main={main} rail={rail} /> : main}
    </>
  );
}
