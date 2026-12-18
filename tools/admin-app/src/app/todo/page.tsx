import Link from 'next/link';
import { redirect } from 'next/navigation';
import { splitTodoBody } from '@/lib/todo-body';
import { headers } from 'next/headers';
import { BodySections, DocRefs, planHref, vscodeLink } from './parts';
import { BacklogView, type BacklogQuery } from './backlog-view';
import { readSnapshot, writeAccess, writeState } from '@/lib/todo-snapshot';
import { DataTable, DetailList, DetailSheet, PanelCard, StatusBadge, TableBody, TableCell, TableFrame, TableHead, TableHeader, TableRow, type DataTableColumn, type DataTableRow, type Tone } from '@/components/admin';
import { PageHead } from '@/components/ui';
import { MonthlyReviewPlan } from '@/components/MonthlyReviewPlan';
import { renderMarkdown } from '@/lib/markdown';
import { projectRefsByBacklogId } from '@/lib/project';
import CopyButton from '@/components/CopyButton';
import {
  todoBoard,
  backlogIndex,
  visibleTodoCards,
  type TodoCard,
  type Tier,
  type TodoStatus,
  type BacklogRef,
} from '@/lib/todo';
import { todayJst } from '../../../../../scripts/lib/jst-date.mjs';

export const dynamic = 'force-dynamic';

/**
 * backlog はタスクマスタで、全件の着手順・履歴・状態の変更は backlog-view.tsx が描く。monthly は [時期:] が今月を含むカード（backlog と同じ表）、
 * weekly は weekly.md の表の各行。annual は /plan/roadmap へ転送する（年間は [時期:] で描く）。
 */

type Query = BacklogQuery & { f?: string };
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

  // 逆方向の結線: このタスクを参照している docs 文書（backlog 層でだけ引く）
  const docRefs = isCardList ? projectRefsByBacklogId() : new Map<string, { slug: string; title: string }[]>();

  // weekly は本文を複製せず ID で backlog を参照するので、表示側で join する
  // （月間はカードそのものを出すので join 不要。annual は画面を持たない）。
  const backlogRefs = layer === 'weekly' ? backlogIndex() : undefined;

  const activeCount = layerCards.filter((card) => !card.complete).length;
  const completeCount = layerCards.length - activeCount;
  const completedAreHidden = displayedLayerCards.length !== layerCards.length;
  const sub = layer === 'monthly'
      ? `${board.month.slice(0, 4)}年${Number(board.month.slice(5))}月 · ${layerCards.length}件`
    : `未完了 ${activeCount}件${completeCount && !completedAreHidden ? ` / 完了 ${completeCount}件` : ''}`;

  if (isBacklog) {
    const access = writeAccess(await headers());
    return (
      <BacklogView query={query} snapshot={readSnapshot()} access={access} token={access.ok ? writeState().token : null}
        docRefs={docRefs} planPaths={new Map(layerCards.filter((c) => c.id && c.planPath).map((c) => [c.id as string, c.planPath as string]))} />
    );
  }
  const main = isCardList ? (
    <BacklogTable cards={displayedLayerCards} focusId={query.id} docRefs={docRefs} />
  ) : (
    <PlanTable cards={displayedLayerCards} annual={layer === 'annual'} backlogRefs={backlogRefs} />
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

      {main}
    </>
  );
}
