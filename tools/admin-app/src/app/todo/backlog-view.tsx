import Link from 'next/link';
import type React from 'react';
import { DataTable, DetailList, DetailSheet, FilterSelect, PanelCard, StatusBadge, FilterBar, FilterChip, type DataTableColumn, type DataTableRow, type FilterOption, type Tone, type UpTo5 } from '@/components/admin';
import { PageHead } from '@/components/ui';
import { Input } from '@/components/ui/input';
import BacklogOperation from '@/components/BacklogOperation';
import { jstDateTime } from '@/lib/format';
import { repoPath } from '@/lib/repo-root';
import { splitTodoBody } from '@/lib/todo-body';
import type { LedgerEvent, OpenCard, Snapshot } from '@/lib/todo-snapshot';
import { BodySections, DocRefs, planHref, vscodeLink } from './parts';
import { historyOf } from '../../../../../scripts/lib/backlog-board.mjs';
import { operationsFor } from '../../../../../scripts/lib/backlog-operations.mjs';
import { TODO_DIR, whenCovers } from '../../../../../scripts/lib/backlog-lib.mjs';
import { LANES } from '../../../../../scripts/lib/backlog-lanes.mjs';

/**
 * バックログの層。未完了のカードを「今やる・運営者待ち・日付待ち」の 3 つのタブに分け（判定は scripts/lib/backlog-lanes.mjs）、
 * lib/todo-snapshot.ts の 1 回の読み取りから描く。順位・集計・検知は scripts/lib/backlog-board.mjs（CLI と同じ関数）で、
 * ここは並べることと絞り込むことだけを行う。タブと絞り込みはすべて URL で再現できる。
 */
export type BacklogQuery = {
  l?: string; v?: string; t?: string; k?: string; s?: string; d?: string; o?: string; w?: string; due?: string; wk?: string; q?: string; id?: string;
};
type Ok = Extract<Snapshot, { ok: true }>;
type Rank = Ok['board']['rank'][number];
type State = 'ready' | 'wip' | 'wait' | 'hold' | 'later';
type Lane = keyof typeof LANES;
interface Row { card: OpenCard; rank: Rank; state: State; owner: string | null }

const TIER_LABEL: Record<string, string> = { high: '高', mid: '中', low: '低', hold: '判断待ち' };
const STATE: Record<State, { label: string; tone: Tone }> = {
  ready: { label: '着手可', tone: 'good' }, wip: { label: '進行中', tone: 'warn' }, wait: { label: '条件待ち', tone: 'neutral' },
  hold: { label: '判断待ち', tone: 'info' }, later: { label: '翌月以降', tone: 'neutral' },
};
const DUE = { over: '期限超過', week: '7日以内', set: '期日あり', none: '期日なし' } as const;
const OUTCOME: Record<string, string> = {
  done: '完了', swept: '整理', merged: '統合', dropped: '見送り', reopened: '再発として起票', reviewed: '効果を判定', observed: '観測',
  updated: '変更', resumed: '再開', released: '担当を解除', blocked: '保留', claimed: '担当を登録',
};
const PRIORITY_LANE = ['緊急不具合', '期限', '通常'];
const NONE = <span className="text-muted-foreground">—</span>;

function href(q: BacklogQuery, patch: Partial<BacklogQuery>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...q, ...patch })) if (value) params.set(key, value);
  const search = params.toString();
  return search ? '/todo?' + search : '/todo';
}
const idHref = (id: string) => '/todo?id=' + id;
const plusDays = (date: string, n: number) => new Date(Date.parse(date + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);

function dueKey(card: OpenCard, today: string): keyof typeof DUE {
  if (!card.due) return 'none';
  return card.due < today ? 'over' : card.due <= plusDays(today, 7) ? 'week' : 'set';
}

/** 読み取り元・時刻・版と、この画面でできること（見る／依頼文を作る／保存する）。 */
function SourceBar({ snap, access }: { snap: Ok; access: { ok: boolean; reason?: string } }) {
  const g = snap.git;
  return (
    <p className="mb-3 text-xs leading-relaxed text-muted-foreground">
      {jstDateTime(snap.readAt)} に手元の台帳（{TODO_DIR}/backlog.md と履歴）を読みました。
      {g.error ? ' git の状態は読めません（' + g.error + '）。' : ` ${g.branch ?? '不明'} @ ${g.commit ?? '不明'}。`}
      {g.error ? '' : g.dirty.length ? ` 記録（commit）前の変更あり: ${g.dirty.join('・')}。` : ' 台帳に記録前の変更はありません。'}
      {' '}台帳の版 {snap.version}。リモートの最新とは比べていません（読み込み時に git を更新しないため）。
      <br />
      できること: 見る ○／作業依頼の文を作る ○／手元の台帳へ保存する {access.ok ? '○' : '×（' + (access.reason ?? '閲覧のみ') + '）'}
    </p>
  );
}

function IdLine({ id, title, pre, post }: { id: string; title?: string | null; pre?: string | null; post?: string | null }) {
  return (
    <li>
      {pre ? pre + '　' : ''}
      <Link className="underline underline-offset-2" href={idHref(id)}>{id}</Link>
      {title ? '　' + title : ''}
      {post ? <span className="text-muted-foreground">（{post}）</span> : null}
    </li>
  );
}

type Brief = { id: string; title: string; due?: string | null; wait?: string | null; resume?: string | null };
const BriefList = ({ items }: { items: Brief[] }) => (
  <ul className="space-y-1">
    {items.map((c) => <IdLine key={c.id} id={c.id} title={c.title} pre={c.due} post={c.wait ? c.wait + '待ち／' + c.resume : null} />)}
  </ul>
);

/** 今やるタブの先頭。今日の選定（npm run backlog -- daily と同じ結果）。 */
function TodayPanel({ snap }: { snap: Ok }) {
  const s = snap.board.status;
  const d = snap.board.daily;
  return (
    <PanelCard title="今日の選定">
      <div className="space-y-2 text-sm">
        {!d ? (
          <p>選定を止めました（{snap.board.dailyError}）。件数を 0 とは扱いません。</p>
        ) : d.run.length ? (
          <ul className="space-y-1">
            {d.run.map((r: { id: string; title: string; lane: string }) => <IdLine key={r.id} id={r.id} title={r.title} pre={r.lane} />)}
          </ul>
        ) : d.next.length && d.capacity === 0 ? (
          <p>
            着手できる候補は {d.next.length} 件ありますが、進行枠の空きが 0 です（進行中 {s.wip.length}/{s.limit}
            {d.claimed.length ? '・別の作業場所で担当中 ' + d.claimed.length + ' 件' : ''}）。新しくは選びません。
          </p>
        ) : (
          <p>今日選ぶ候補はありません。</p>
        )}
        {s.effects.pending.length || d?.handled.length ? (
          <DetailSheet
            trigger={<span className="text-xs underline">判定日が来た効果判定 {s.effects.pending.length} 件</span>}
            title="判定日が来た効果判定"
          >
            <BriefList items={s.effects.pending} />
            {d?.handled.length ? <p className="text-xs text-muted-foreground">今日すでに記録したため選ばない: {d.handled.join(' ')}</p> : null}
          </DetailSheet>
        ) : null}
      </div>
    </PanelCard>
  );
}

/** 日付待ちタブの先頭。閉じたカードの効果判定のうち、判定日がまだ来ていないもの。 */
function UpcomingEffects({ snap }: { snap: Ok }) {
  const { upcoming } = snap.board.status.effects;
  if (!upcoming.length) return null;
  return (
    <p className="m-0 text-sm">
      <DetailSheet trigger={<span className="underline">これからの効果判定 {upcoming.length} 件（次は {upcoming[0]!.due}）</span>} title="これからの効果判定" description="作業は終わり、判定日に数字を読むもの">
        <BriefList items={upcoming} />
      </DetailSheet>
    </p>
  );
}

/** 台帳の点検。取りこぼしの候補と直近の増減。毎日は見ないので畳んで一覧の下に置く。 */
function LedgerCheck({ snap, access }: { snap: Ok; access: { ok: boolean; reason?: string } }) {
  const { board } = snap;
  const f = board.status.flow;
  const kinds = [...new Set(board.oversights.map((o) => o.kind))];
  return (
    <p className="m-0 text-sm">
      <DetailSheet trigger={<span className="underline">台帳の点検（確認の候補 {board.oversights.length} 件）</span>} title="台帳の点検" description={`直近7日の起票 ${f.filed7} 件と終了 ${f.closed7} 件`}>
        {board.oversights.length ? (
          kinds.map((kind) => {
            const items = board.oversights.filter((o) => o.kind === kind);
            return (
              <details key={kind}>
                <summary className="cursor-pointer font-medium">{kind}（{items.length}件）</summary>
                <ul className="space-y-1">
                  {items.map((o, i) => (
                    <li key={o.id + i}>
                      <Link className="underline underline-offset-2" href={idHref(o.id)}>{o.id}</Link>{'　'}{o.basis}
                      <span className="text-muted-foreground">{'　'}→ {o.action}</span>
                    </li>
                  ))}
                </ul>
              </details>
            );
          })
        ) : <p>候補はありません。</p>}
        <p className="text-xs leading-relaxed text-muted-foreground">
          直近28日間の実装記録 {f.implemented}件、整理 {f.cleanup}件、統合 {f.merged}件、見送り {f.dropped}件、再発 {f.reopened}件、
          旧完了（分類なし） {f.unclassified}件。期間内起票の実装率は{f.completionRate == null ? '集計不可（起票日の不足または対象なし）' : f.completionRate + '%'}。
        </p>
        <SourceBar snap={snap} access={access} />
      </DetailSheet>
    </p>
  );
}

/** 履歴の 1 件ずつ。記録に無い項目は出さない（推測で埋めない）。 */
function History({ events, self }: { events: LedgerEvent[]; self: string }) {
  if (!events.length) return <p className="text-sm text-muted-foreground">履歴の記録はありません。</p>;
  return (
    <ol className="space-y-2 text-sm">
      {events.map((e, i) => (
        <li key={i} className="border-l-2 pl-2 dark:border-input">
          <div>
            {e.at ?? '日付なし'}{'　'}{OUTCOME[e.outcome ?? ''] ?? e.outcome ?? '記録'}
            {e.id !== self ? <>{'　'}<Link className="underline" href={idHref(e.id)}>{e.id}</Link></> : null}
            {e.executor ? <span className="text-muted-foreground">{'　'}{e.executor}</span> : null}
          </div>
          {e.into ? <div>統合先 <Link className="underline" href={idHref(e.into)}>{e.into}</Link></div> : null}
          {e.previousId ? <div>再発元 <Link className="underline" href={idHref(e.previousId)}>{e.previousId}</Link></div> : null}
          {e.note ? <div className="text-muted-foreground [overflow-wrap:anywhere]">{e.note}</div> : null}
          {e.verification ? <div className="text-muted-foreground [overflow-wrap:anywhere]">検証 {e.verification}</div> : null}
          {e.reopenWhen ? <div className="text-muted-foreground">再検討の条件 {e.reopenWhen}</div> : null}
          {e.effectDue ? <div className="text-muted-foreground">効果判定日 {e.effectDue}</div> : null}
          {e.commit ? <div className="mono text-xs text-muted-foreground">記録時の版 {e.commit}</div> : null}
        </li>
      ))}
    </ol>
  );
}

/** 実装・公開・効果を別々に示す。台帳に証跡が無いものは「未確認」。 */
function Evidence({ events, id }: { events: LedgerEvent[]; id: string }) {
  const own = events.filter((e) => e.id === id);
  const closed = own.filter((e) => ['done', 'swept', 'merged', 'dropped'].includes(e.outcome ?? '')).at(-1);
  const reviewed = own.find((e) => e.outcome === 'reviewed');
  const effectDue = own.map((e) => e.effectDue).filter(Boolean).at(-1);
  return (
    <DetailList
      items={[
        { label: '実装・完了の記録', value: closed ? `${closed.at ?? ''} ${OUTCOME[closed.outcome ?? ''] ?? closed.outcome}${closed.verification ? '／検証 ' + closed.verification : ''}` : '未確認（完了の記録なし）' },
        { label: 'PR・本番・外部公開', value: '未確認（台帳に記録する欄がない。PR と公開先の画面で確かめる）' },
        { label: '効果判定', value: reviewed ? `${reviewed.at ?? ''} 判定済み${reviewed.note ? '／' + reviewed.note : ''}` : effectDue ? `未判定（判定日 ${effectDue}）` : '未確認（判定日の記録なし）' },
      ]}
    />
  );
}

function CardDetail({ row, snap, access, token, docRefs, planPath }: {
  row: Row; snap: Ok; access: { ok: boolean; reason?: string }; token: string | null;
  docRefs?: { slug: string; title: string }[]; planPath?: string;
}) {
  const { card, rank } = row;
  const p = rank.priority;
  const refs = snap.board.refs[card.id] ?? { experiments: [], tasks: [] };
  const events = historyOf(snap.entries, card.id) as LedgerEvent[];
  const claim = snap.claims.find((c) => c.id === card.id);
  const options = operationsFor(card, { capacity: snap.board.capacity, month: snap.today.slice(0, 7) });
  const abs = repoPath(TODO_DIR, 'backlog.md');
  return (
    <DetailSheet trigger={card.title} title={card.title} description={card.id}>
      <DetailList
        items={[
          { label: '着手順', value: rank.position ? `${rank.position} 位／着手可 ${snap.board.ranked} 件中` : '順位なし（' + rank.unranked + '）' },
          { label: '区分', value: PRIORITY_LANE[p.lane] },
          { label: '見積', value: `収益 ${p.value}・工数 ${p.effort}・評価 ${p.score}（${p.source === 'card' ? 'カードに記載' : '推定'}）` },
          { label: '販売の根拠', value: p.evidence ? '直近の販売記録あり' : 'なし（販売の記録と結び付いていない）' },
          { label: '順位の理由', value: p.reason },
          { label: '再開条件', value: card.wait ? card.wait + '待ち／' + (card.resume ?? '条件の記載なし') : null },
          { label: '次の確認日', value: card.wait ? rank.check ?? '未設定' : null },
          { label: '担当', value: claim ? `${claim.owner}${claim.branch ? '（' + claim.branch + '）' : ''}${claim.startedAt ? '・' + jstDateTime(claim.startedAt, { short: true }) + ' から' : ''}` : null },
          { label: '優先度', value: TIER_LABEL[card.tier] ?? card.tier },
          { label: '種類・領域', value: [card.kind, card.domain].filter(Boolean).join('・') },
          { label: '時期・期日', value: [card.when, card.due && '期日 ' + card.due].filter(Boolean).join('・') },
          { label: '起票', value: card.filed },
          { label: '検証', value: card.verify },
          { label: '実装計画', value: planPath ? <Link href={planHref(planPath)}>開く</Link> : null },
          { label: '関連文書', value: docRefs?.length ? <DocRefs refs={docRefs} /> : null },
          { label: '実験', value: refs.experiments.length ? <>{refs.experiments.map((e: string) => <Link key={e} className="mr-2 underline" href="/metrics/business">{e}</Link>)}</> : null },
          { label: '関連カード', value: refs.tasks.length ? <>{refs.tasks.map((t: string) => <Link key={t} className="mr-2 underline" href={idHref(t)}>{t}</Link>)}</> : null },
          { label: 'note 同期', value: /note-sync|note の同期|反映待ち/.test(card.body) ? <Link href="/content/note-sync">同期の状態を見る</Link> : null },
          { label: '場所', value: <a href={vscodeLink(abs, card.line)}>{TODO_DIR}/backlog.md:{card.line}</a> },
        ]}
      />
      <BodySections body={card.body} />
      <section>
        <h3 className="mb-1 text-sm font-semibold">証跡</h3>
        <Evidence events={events} id={card.id} />
      </section>
      <section>
        <h3 className="mb-1 text-sm font-semibold">履歴（{events.length}件）</h3>
        <History events={events} self={card.id} />
      </section>
      <BacklogOperation
        card={{ id: card.id, title: card.title, kind: card.kind, verify: card.verify }}
        options={options} version={snap.version} commit={snap.git.commit}
        canSave={access.ok} saveReason={access.reason ?? null} token={token}
      />
    </DetailSheet>
  );
}

function RankTable({ lane, rows, snap, access, token, docRefs, planPaths }: {
  lane: Lane | 'all'; rows: Row[]; snap: Ok; access: { ok: boolean; reason?: string }; token: string | null;
  docRefs: Map<string, { slug: string; title: string }[]>; planPaths: Map<string, string>;
}) {
  const columns: UpTo5<DataTableColumn> = [
    lane === 'operator' ? { key: 'lead', label: '待つ理由' } : lane === 'scheduled' ? { key: 'lead', label: '次に見る日' } : { key: 'lead', label: '順', num: true },
    { key: 'task', label: 'タスク', wrap: true },
    { key: 'tier', label: '優先' },
    { key: 'kind', label: '種類' },
    { key: 'date', label: '期日・確認日' },
  ];
  const data: DataTableRow[] = rows.map((row) => {
    const { card, rank, state } = row;
    const date = card.due ?? (lane === 'scheduled' ? null : rank.check) ?? null;
    const lead = lane === 'operator' ? (card.wait === '外部作業' ? '手作業' : card.wait && card.wait !== '観測' ? card.wait : '判断')
      : lane === 'scheduled' ? rank.date ?? '日付なし' : rank.position;
    const tier = TIER_LABEL[card.tier] ?? card.tier;
    return {
      id: card.id,
      values: { lead, task: card.id + ' ' + card.title, tier, kind: card.kind, date },
      cells: {
        task: (
          <div className="flex min-w-0 flex-wrap items-baseline gap-2 [overflow-wrap:anywhere]">
            <CardDetail row={row} snap={snap} access={access} token={token} docRefs={docRefs.get(card.id)} planPath={planPaths.get(card.id)} />
            <span className="todo-id">{card.id}</span>
            {lane === 'all' || state === 'wip' ? <StatusBadge tone={STATE[state].tone}>{STATE[state].label}</StatusBadge> : null}
            {lane === 'now' && state === 'wait' ? <StatusBadge tone="warn">確認日が来た</StatusBadge> : null}
          </div>
        ),
        date: date ? <StatusBadge tone={date < snap.today ? 'bad' : date === snap.today ? 'warn' : 'neutral'}>{card.due ? '期日 ' : '確認日 '}{date}</StatusBadge> : '—',
      },
    };
  });
  return <DataTable key={lane} columns={columns} rows={data} emptyText="条件に合うカードはありません。絞り込みを解除してください。" />;
}

function ClosedTable({ snap, q }: { snap: Ok; q: string }) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const closed = snap.board.closed.filter((c) => words.every((w) => [c.id, c.title, c.into, ...c.reopenedAs].join(' ').toLowerCase().includes(w)));
  const columns: UpTo5<DataTableColumn> = [
    { key: 'at', label: '終了日' }, { key: 'title', label: 'タスク', wrap: true },
    { key: 'outcome', label: '結果' }, { key: 'next', label: '行き先', sortable: false }, { key: 'effect', label: '効果判定' },
  ];
  const rows: DataTableRow[] = closed.map((c) => {
    const next = [c.into && '統合先 ' + c.into, ...c.reopenedAs.map((r: string) => '再発 ' + r)].filter(Boolean) as string[];
    const effect = c.reviewedAt ? '判定済み ' + c.reviewedAt : c.effectDue ? '未判定（判定日 ' + c.effectDue + '）' : c.outcome === 'done' ? '未確認' : null;
    return {
      id: c.id,
      values: { at: c.at, title: c.title ?? '（題名の記録なし）', outcome: OUTCOME[c.outcome] ?? c.outcome, next: next.join(' '), effect },
      cells: {
        title: (
          <span className="flex flex-wrap items-baseline gap-2">
            {c.title ?? '（題名の記録なし）'}
            <Link className="todo-id underline" href={href({ v: 'closed', q }, { id: c.id })}>{c.id}</Link>
          </span>
        ),
        next: next.length ? <>{next.map((n) => <Link key={n} className="mr-2 underline" href={idHref(n.split(' ')[1]!)}>{n}</Link>)}</> : NONE,
      },
    };
  });
  return <DataTable key={q} columns={columns} rows={rows} emptyText="条件に合う終了済みの案件はありません" />;
}

/** ID を指定したときの履歴。台帳に残っていない番号もここで引ける。 */
function IdPanel({ id, snap, detail }: { id: string; snap: Ok; detail: React.ReactNode }) {
  const card = snap.cards.find((c) => c.id === id);
  const events = historyOf(snap.entries, id) as LedgerEvent[];
  const closed = snap.board.closed.find((c) => c.id === id);
  return (
    <PanelCard title={id + ' の記録'} >
      <div className="space-y-3 text-sm">
        <p>
          {card ? <>台帳にあります（押すと詳細）: {detail}</>
            : closed ? <>終了済み（{OUTCOME[closed.outcome] ?? closed.outcome}・{closed.at ?? '日付なし'}）: {closed.title ?? '題名の記録なし'}</>
            : events.length ? '台帳にはありません。ほかの案件の記録の中に出てきます。'
            : '台帳にも履歴にも記録がありません（履歴の記録を始める前に閉じた番号か、番号の誤りです）。'}
        </p>
        {closed?.into ? <p>統合先: <Link className="underline" href={idHref(closed.into)}>{closed.into}</Link></p> : null}
        {closed?.reopenedAs.length ? <p>再発として起票: {closed.reopenedAs.map((r: string) => <Link key={r} className="mr-2 underline" href={idHref(r)}>{r}</Link>)}</p> : null}
        {!card && (closed || events.length) ? <Evidence events={events} id={id} /> : null}
        {events.length ? <History events={events} self={id} /> : null}
      </div>
    </PanelCard>
  );
}

export function BacklogView({ query, snapshot, access, token, docRefs, planPaths }: {
  query: BacklogQuery; snapshot: Snapshot; access: { ok: boolean; reason?: string }; token: string | null;
  docRefs: Map<string, { slug: string; title: string }[]>; planPaths: Map<string, string>;
}) {
  if (!snapshot.ok) {
    return (
      <>
        <PageHead title="バックログ" sub="読み込めません" />
        <PanelCard title="台帳を読めません">
          <p className="text-sm">{jstDateTime(snapshot.readAt)} の読み取りに失敗しました（{snapshot.error}）。件数や順位は表示しません（0 件とは扱いません）。</p>
        </PanelCard>
      </>
    );
  }
  const snap = snapshot;
  const { board, today } = snap;
  const rankById = new Map(board.rank.map((r) => [r.id, r]));
  const ownerById = new Map(snap.claims.map((c) => [c.id, c.owner]));
  const stateOf = (card: OpenCard, rank: Rank): State =>
    rank.position ? 'ready' : card.wip ? 'wip' : card.wait ? 'wait' : card.tier === 'hold' ? 'hold' : 'later';
  const all: Row[] = snap.cards.map((card) => {
    const rank = rankById.get(card.id)!;
    return { card, rank, state: stateOf(card, rank), owner: ownerById.get(card.id) ?? null };
  });
  const order: State[] = ['ready', 'wip', 'wait', 'hold', 'later'];
  all.sort((a, b) =>
    (a.rank.position ?? 1e9) - (b.rank.position ?? 1e9) || order.indexOf(a.state) - order.indexOf(b.state) ||
    (a.rank.check ?? a.card.when ?? '9').localeCompare(b.rank.check ?? b.card.when ?? '9') || a.card.id.localeCompare(b.card.id));

  const view = query.v === 'closed' ? 'closed' : 'rank';
  const q = (query.q ?? '').trim().slice(0, 100);
  // タブの指定が無いとき、条件つきのリンクは全件から探し、素の /todo は「今やる」を開く
  const asked = [query.t, query.k, query.s, query.d, query.o, query.w, query.due, query.wk, q].some(Boolean);
  const lane: Lane | 'all' = query.l && Object.hasOwn(LANES, query.l) ? (query.l as Lane) : query.l === 'all' || asked ? 'all' : 'now';
  if (lane === 'operator') all.sort((a, b) => (a.card.wait ?? '').localeCompare(b.card.wait ?? '') || (a.rank.date ?? '9999').localeCompare(b.rank.date ?? '9999'));
  if (lane === 'scheduled') all.sort((a, b) => (a.rank.date ?? '9999').localeCompare(b.rank.date ?? '9999') || a.card.id.localeCompare(b.card.id));
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const tests: Record<string, (r: Row) => boolean> = {
    l: (r) => lane === 'all' || r.rank.lane === lane,
    s: (r) => !query.s || r.state === query.s,
    t: (r) => !query.t || r.card.tier === query.t,
    k: (r) => !query.k || r.card.kind === query.k,
    d: (r) => !query.d || r.card.domain === query.d,
    o: (r) => !query.o || (query.o === 'none' ? !r.owner : r.owner === query.o),
    w: (r) => !query.w || Boolean(whenCovers(r.card.when, query.w)),
    due: (r) => !query.due || dueKey(r.card, today) === query.due || (query.due === 'set' && Boolean(r.card.due)),
    wk: (r) => !query.wk || r.card.wait === query.wk,
    q: (r) => words.every((w) => [r.card.id, r.card.title, r.card.body, r.card.domain, r.card.kind].join(' ').toLowerCase().includes(w)),
  };
  const scope = (except?: string) => all.filter((r) => Object.entries(tests).every(([key, test]) => key === except || test(r)));
  const visible = scope();
  const now: BacklogQuery = { l: lane, v: query.v, t: query.t, k: query.k, s: query.s, d: query.d, o: query.o, w: query.w, due: query.due, wk: query.wk, q: q || undefined };
  const filtered = Object.entries(now).some(([key, value]) => key !== 'v' && key !== 'l' && value);

  const select = (param: keyof BacklogQuery, label: string, labels: Record<string, string> | null, match: (r: Row, key: string) => boolean, keys: string[]) => {
    const rows = scope(param);
    const counted = keys.map((key) => ({ key, count: rows.filter((r) => match(r, key)).length }));
    const options: FilterOption[] = [
      { label: 'すべて', href: href(now, { [param]: undefined }), active: !now[param], count: rows.length },
      ...counted
        .filter((o) => o.count > 0 || now[param] === o.key)
        .map(({ key, count }) => ({ label: labels?.[key] ?? key, href: href(now, { [param]: key }), active: now[param] === key, count })),
    ];
    return <FilterSelect key={param} label={label} options={options} />;
  };
  const laneCount = (key: Lane) => all.filter((r) => r.rank.lane === key).length;
  const uniq = (values: (string | null | undefined)[]) => [...new Set(values.filter((v): v is string => Boolean(v)))].sort();
  const months = uniq(all.flatMap((r) => (r.card.when ?? '').split('..')));
  const domains = uniq(all.map((r) => r.card.domain));
  const owners = uniq(all.map((r) => r.owner));

  const focus = query.id && /^DN-\d{4}$/.test(query.id) ? query.id : null;
  const focusRow = focus ? all.find((r) => r.card.id === focus) : undefined;

  const selects = view === 'rank' ? [
    lane === 'all' ? select('s', '状態', Object.fromEntries(order.map((k) => [k, STATE[k].label])), (r, k) => r.state === k, order) : null,
    select('t', '優先度', TIER_LABEL, (r, k) => r.card.tier === k, ['high', 'mid', 'low', 'hold']),
    select('k', '種類', null, (r, k) => r.card.kind === k, uniq(all.map((r) => r.card.kind))),
    lane === 'now' ? null : select('wk', '待つ理由', null, (r, k) => r.card.wait === k, uniq(all.map((r) => r.card.wait))),
    select('due', '期限', DUE, (r, k) => dueKey(r.card, today) === k, ['over', 'week', 'set', 'none']),
    select('d', '領域', null, (r, k) => r.card.domain === k, domains),
    select('o', '担当', { none: '担当なし' }, (r, k) => (k === 'none' ? !r.owner : r.owner === k), ['none', ...owners]),
    select('w', '時期', null, (r, k) => Boolean(whenCovers(r.card.when, k)), months),
  ] : null;

  return (
    <>
      <PageHead title="バックログ" sub={view === 'rank' ? `今やる ${laneCount('now')}件・進行枠の空き ${board.capacity}` : `終了済み ${board.closed.length}件`} />
      <div className="flex flex-col gap-3">
        <FilterBar className="mb-0!">
          {(Object.keys(LANES) as Lane[]).map((key) => (
            <FilterChip key={key} href={href({}, { l: key })} active={view === 'rank' && lane === key}>{LANES[key]} {laneCount(key)}</FilterChip>
          ))}
          <FilterChip href={href({}, { l: 'all' })} active={view === 'rank' && lane === 'all'}>すべて {all.length}</FilterChip>
          <FilterChip href={href({}, { v: 'closed' })} active={view === 'closed'}>終了済み {board.closed.length}</FilterChip>
        </FilterBar>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {selects}
          <form method="get" action="/todo" className="flex items-center gap-2">
            {(['l', 'v', 't', 'k', 's', 'd', 'o', 'w', 'due', 'wk'] as const).map((key) => now[key] ? <input key={key} type="hidden" name={key} value={now[key]} /> : null)}
            <Input name="q" defaultValue={q} maxLength={100} aria-label="ID・キーワードで探す" placeholder="ID・キーワードで探す（Enter）" className="h-7 w-56 text-xs" />
          </form>
          {filtered ? <Link className="text-xs underline" href={href({ l: lane, v: query.v }, {})}>絞り込みを解除</Link> : null}
        </div>

        {focus ? (
          <IdPanel id={focus} snap={snap} detail={focusRow ? (
            <CardDetail row={focusRow} snap={snap} access={access} token={token} docRefs={docRefs.get(focus)} planPath={planPaths.get(focus)} />
          ) : null} />
        ) : null}
        {view === 'closed' ? <ClosedTable snap={snap} q={q} /> : (
          <>
            {lane === 'now' ? <TodayPanel snap={snap} /> : lane === 'scheduled' ? <UpcomingEffects snap={snap} /> : null}
            <RankTable lane={lane} rows={visible} snap={snap} access={access} token={token} docRefs={docRefs} planPaths={planPaths} />
            <LedgerCheck snap={snap} access={access} />
          </>
        )}
      </div>
    </>
  );
}
