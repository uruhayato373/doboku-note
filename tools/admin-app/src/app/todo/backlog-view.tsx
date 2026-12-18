import Link from 'next/link';
import type React from 'react';
import { DataTable, DetailList, DetailSheet, Facet, FacetHead, FacetShell, PanelCard, StatusBadge, FilterBar, FilterChip, type DataTableColumn, type DataTableRow, type FacetItem, type Tone } from '@/components/admin';
import { PageHead } from '@/components/ui';
import { Button } from '@/components/ui/button';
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

/**
 * バックログの層（DN-1482）。全件の着手順・今日の判断・取りこぼしの候補・終了後の追跡を、
 * lib/todo-snapshot.ts の 1 回の読み取りから描く。順位・集計・検知は scripts/lib/backlog-board.mjs（CLI と同じ関数）で、
 * ここは並べることと絞り込むことだけを行う。絞り込みはすべて URL で再現できる。
 */
export type BacklogQuery = {
  v?: string; t?: string; k?: string; s?: string; d?: string; o?: string; w?: string; due?: string; wk?: string; q?: string; id?: string;
};
type Ok = Extract<Snapshot, { ok: true }>;
type Rank = Ok['board']['rank'][number];
type State = 'ready' | 'wip' | 'wait' | 'hold' | 'later';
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
const LANE = ['緊急不具合', '期限', '通常'];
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

function TodayPanel({ snap }: { snap: Ok }) {
  const { board } = snap;
  const s = board.status;
  const d = board.daily;
  const f = s.flow;
  type Q = { id: string; title: string; due?: string | null; wait?: string | null; resume?: string | null };
  const list = (items: Q[]) => (
    <ul className="space-y-1">
      {items.map((c) => <IdLine key={c.id} id={c.id} title={c.title} pre={c.due} post={c.wait ? c.wait + '待ち／' + c.resume : null} />)}
    </ul>
  );
  const groups: [string, Q[]][] = [
    ['期限超過 ' + s.overdue + '件と今後7日間', s.due], ['優先度の高い不具合', s.critical],
    ['進行中 ' + s.wip.length + '/' + s.limit, s.wip], ['条件待ち', s.waiting], ['着手可能で起票から30日超', s.aged],
    ['効果判定待ち', s.effects.pending],
  ];
  const kinds = [...new Set(board.oversights.map((o) => o.kind))];
  return (
    <PanelCard title="今日の判断" className="mb-3">
      <div className="space-y-3 text-sm">
        <section>
          <h3 className="mb-1 text-sm font-semibold">運営者が今日判断すること</h3>
          {s.decisions.length ? list(s.decisions) : <p>今日判断できる案件はありません。</p>}
        </section>
        <section>
          <h3 className="mb-1 text-sm font-semibold">今日の選定（npm run backlog -- daily と同じ結果）</h3>
          {!d ? (
            <p>選定を止めました（{board.dailyError}）。件数を 0 とは扱いません。</p>
          ) : (
            <>
              {d.run.length ? (
                <ul className="space-y-1">
                  {d.run.map((r: { id: string; title: string; lane: string; next: string }) => <IdLine key={r.id} id={r.id} title={r.title} pre={r.lane} post={r.next} />)}
                </ul>
              ) : d.next.length && d.capacity === 0 ? (
                <p>
                  着手できる候補は {d.next.length} 件ありますが、進行枠の空きが 0 です（進行中 {s.wip.length}/{s.limit}
                  {d.claimed.length ? '・別の作業場所で担当中 ' + d.claimed.length + ' 件' : ''}）。新しくは選びません。
                </p>
              ) : (
                <p>今日選ぶ候補はありません。</p>
              )}
              {d.next.length ? (
                <details>
                  <summary className="cursor-pointer">次の候補（{d.next.length}件）</summary>
                  <ul className="space-y-1">
                    {d.next.slice(0, 10).map((r: { id: string; title: string; lane: string }) => <IdLine key={r.lane + r.id} id={r.id} title={r.title} pre={r.lane} />)}
                  </ul>
                </details>
              ) : null}
              {d.handled.length ? <p className="text-xs text-muted-foreground">今日すでに記録したため選ばない: {d.handled.join(' ')}</p> : null}
              {d.operator.length ? (
                <details>
                  <summary className="cursor-pointer">運営者の確認が要る再開（{d.operator.length}件）</summary>
                  <ul className="space-y-1">
                    {d.operator.map((r: { id: string; title: string; due: string | null; where: string }) => <IdLine key={r.id} id={r.id} title={r.title} pre={r.due} post={r.where} />)}
                  </ul>
                </details>
              ) : null}
              {d.stalled.length ? (
                <details>
                  <summary className="cursor-pointer">確認日を過ぎて動いていない待ち（{d.stalled.length}件）</summary>
                  <ul className="space-y-1">
                    {d.stalled.map((r: { id: string; title: string; due: string | null }) => <IdLine key={r.id} id={r.id} title={r.title} pre={r.due} />)}
                  </ul>
                </details>
              ) : null}
            </>
          )}
        </section>
        <div className="grid gap-2 md:grid-cols-2">
          {groups.map(([name, items]) => (
            <details key={name}>
              <summary className="cursor-pointer font-medium">{name}（{items.length}件）</summary>
              {list(items)}
            </details>
          ))}
        </div>
        <section>
          <h3 className="mb-1 text-sm font-semibold">確認の候補（{board.oversights.length}件・自動では何も変えません）</h3>
          {board.oversights.length ? (
            <div className="grid gap-2 md:grid-cols-2">
              {kinds.map((kind) => {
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
              })}
            </div>
          ) : <p>候補はありません。</p>}
        </section>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {s.today} 時点で着手可 {s.ready}件。直近28日間の実装記録 {f.implemented}件、整理 {f.cleanup}件、統合 {f.merged}件、
          見送り {f.dropped}件、再発 {f.reopened}件、旧完了（分類なし） {f.unclassified}件。
          期間内起票の実装率は{f.completionRate == null ? '集計不可（起票日の不足または対象なし）' : f.completionRate + '%'}。
        </p>
      </div>
    </PanelCard>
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
          { label: '区分', value: LANE[p.lane] },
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

function RankTable({ rows, snap, access, token, docRefs, planPaths }: {
  rows: Row[]; snap: Ok; access: { ok: boolean; reason?: string }; token: string | null;
  docRefs: Map<string, { slug: string; title: string }[]>; planPaths: Map<string, string>;
}) {
  const columns: DataTableColumn[] = [
    { key: 'pos', label: '順', num: true },
    { key: 'task', label: 'タスク', wrap: true },
  ];
  const data: DataTableRow[] = rows.map((row) => {
    const { card, rank, state } = row;
    const p = rank.priority;
    const date = card.due ?? rank.check;
    const summary = splitTodoBody(card.body).summary;
    return {
      id: card.id,
      values: { pos: rank.position, task: card.id + ' ' + card.title },
      cells: {
        task: (
          <div className="min-w-0 [overflow-wrap:anywhere]">
            <CardDetail row={row} snap={snap} access={access} token={token} docRefs={docRefs.get(card.id)} planPath={planPaths.get(card.id)} />
            {summary ? <p className="m-0 mt-0.5 text-xs text-muted-foreground">{summary}</p> : null}
            <div className="todo-task-meta">
              <span className="todo-id">{card.id}</span>
              <StatusBadge tone={STATE[state].tone}>{STATE[state].label}</StatusBadge>
              <span className="todo-priority"><span className={'tier-dot ' + card.tier} />{TIER_LABEL[card.tier] ?? card.tier}</span>
              {card.kind ? <span>{card.kind}</span> : null}
              {row.owner ? <span>{row.owner}</span> : null}
              {date ? <StatusBadge tone={date < snap.today ? 'bad' : date === snap.today ? 'warn' : 'neutral'}>{card.due ? '期日 ' : '確認日 '}{date}</StatusBadge> : null}
              <span>収益 {p.value}・工数 {p.effort}（{p.source === 'card' ? 'カードに記載' : '推定'}{p.evidence ? '・販売記録あり' : ''}）</span>
            </div>
            <p className="m-0 mt-0.5 text-xs text-muted-foreground">
              {rank.position ? LANE[p.lane] + '／' + p.reason : rank.unranked}
              {card.wait && card.resume ? '／' + card.resume : ''}
            </p>
          </div>
        ),
      },
    };
  });
  return <DataTable columns={columns} rows={data} pageSize={200} emptyText="条件に合うカードはありません。絞り込みを解除してください。" />;
}

function ClosedTable({ snap, q }: { snap: Ok; q: string }) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const closed = snap.board.closed.filter((c) => words.every((w) => [c.id, c.title, c.into, ...c.reopenedAs].join(' ').toLowerCase().includes(w)));
  const columns: DataTableColumn[] = [
    { key: 'at', label: '終了日' }, { key: 'id', label: 'ID' }, { key: 'title', label: 'タスク', wrap: true },
    { key: 'outcome', label: '結果' }, { key: 'next', label: '行き先', sortable: false }, { key: 'effect', label: '効果判定' },
  ];
  const rows: DataTableRow[] = closed.map((c) => {
    const next = [c.into && '統合先 ' + c.into, ...c.reopenedAs.map((r: string) => '再発 ' + r)].filter(Boolean) as string[];
    const effect = c.reviewedAt ? '判定済み ' + c.reviewedAt : c.effectDue ? '未判定（判定日 ' + c.effectDue + '）' : c.outcome === 'done' ? '未確認' : null;
    return {
      id: c.id,
      values: { at: c.at, id: c.id, title: c.title ?? '（題名の記録なし）', outcome: OUTCOME[c.outcome] ?? c.outcome, next: next.join(' '), effect },
      cells: {
        id: <Link className="underline" href={href({ v: 'closed', q }, { id: c.id })}>{c.id}</Link>,
        next: next.length ? <>{next.map((n) => <Link key={n} className="mr-2 underline" href={idHref(n.split(' ')[1]!)}>{n}</Link>)}</> : NONE,
      },
    };
  });
  return (
    <>
      <p className="mb-2 text-xs text-muted-foreground">
        終了した {closed.length} 件を表示（履歴に終了の記録がある全 {snap.board.closed.length} 件中）。履歴の記録を始める前に閉じた番号は含みません。
      </p>
      <DataTable columns={columns} rows={rows} pageSize={50} filter="ID・題名・結果で絞り込む" emptyText="条件に合う終了済みの案件はありません" />
    </>
  );
}

/** ID を指定したときの履歴。台帳に残っていない番号もここで引ける。 */
function IdPanel({ id, snap, detail }: { id: string; snap: Ok; detail: React.ReactNode }) {
  const card = snap.cards.find((c) => c.id === id);
  const events = historyOf(snap.entries, id) as LedgerEvent[];
  const closed = snap.board.closed.find((c) => c.id === id);
  return (
    <PanelCard title={id + ' の記録'} className="mb-3">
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
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const tests: Record<string, (r: Row) => boolean> = {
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
  const now: BacklogQuery = { v: query.v, t: query.t, k: query.k, s: query.s, d: query.d, o: query.o, w: query.w, due: query.due, wk: query.wk, q: q || undefined };
  const filtered = Object.entries(now).some(([key, value]) => key !== 'v' && value);

  const facet = (param: keyof BacklogQuery, labels: Record<string, string> | null, pick: (r: Row) => string | null, keys?: string[]): FacetItem[] => {
    const rows = scope(param);
    const counts = new Map<string, number>();
    for (const r of rows) { const key = pick(r); if (key) counts.set(key, (counts.get(key) ?? 0) + 1); }
    const list = (keys ?? [...counts.keys()].sort()).filter((key) => counts.has(key) || now[param] === key);
    return [
      { key: '__all', label: 'すべて', count: rows.length, href: href(now, { [param]: undefined }), active: !now[param] },
      ...list.map((key) => ({ key, label: labels?.[key] ?? key, count: counts.get(key) ?? 0, href: href(now, { [param]: key }), active: now[param] === key })),
    ];
  };
  const months = [...new Set(all.flatMap((r) => (r.card.when ?? '').split('..')).filter(Boolean))].sort();
  const domains = [...new Set(all.map((r) => r.card.domain).filter(Boolean))].sort() as string[];
  const owners = [...new Set(all.map((r) => r.owner).filter(Boolean))].sort() as string[];
  const select = 'h-8 rounded-md border bg-background px-2 text-sm dark:border-input';

  const focus = query.id && /^DN-\d{4}$/.test(query.id) ? query.id : null;
  const focusRow = focus ? all.find((r) => r.card.id === focus) : undefined;

  const rail = (
    <>
      <FacetHead clearHref={filtered ? href({ v: query.v }, {}) : null} />
      <Facet title="状態" items={facet('s', Object.fromEntries(order.map((k) => [k, STATE[k].label])), (r) => r.state, order)} />
      <Facet title="優先度" items={facet('t', TIER_LABEL, (r) => r.card.tier, ['high', 'mid', 'low', 'hold'])} />
      <Facet title="種類" items={facet('k', null, (r) => r.card.kind)} />
      <Facet title="条件待ち" items={facet('wk', null, (r) => r.card.wait)} />
      <Facet title="期限" items={facet('due', DUE, (r) => dueKey(r.card, today), ['over', 'week', 'set', 'none'])} />
    </>
  );

  return (
    <>
      <PageHead title="バックログ" sub={view === 'rank' ? `${visible.length} / ${all.length}件を表示・着手可 ${board.ranked}件・進行枠の空き ${board.capacity}` : `終了済み ${board.closed.length}件`} />
      <SourceBar snap={snap} access={access} />
      <FilterBar className="mb-3">
        <FilterChip href={href(now, { v: undefined, id: undefined })} active={view === 'rank'}>着手順（全 {all.length} 件）</FilterChip>
        <FilterChip href={href({ q: q || undefined }, { v: 'closed' })} active={view === 'closed'}>終了後の追跡（{board.closed.length} 件）</FilterChip>
      </FilterBar>
      <form method="get" action="/todo" className="mb-3 flex flex-wrap items-end gap-2">
        {(['v', 't', 'k', 's', 'due', 'wk'] as const).map((key) => now[key] ? <input key={key} type="hidden" name={key} value={now[key]} /> : null)}
        <label className="flex min-w-[180px] flex-1 flex-col gap-1 text-xs">
          ID・キーワード
          <Input name="q" defaultValue={q} maxLength={100} placeholder="DN-1479 / note 同期" />
        </label>
        {view === 'rank' ? (
          <>
            <label className="flex flex-col gap-1 text-xs">
              領域
              <select name="d" defaultValue={query.d ?? ''} className={select}>
                <option value="">すべて</option>
                {domains.map((d) => <option key={d}>{d}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs">
              担当
              <select name="o" defaultValue={query.o ?? ''} className={select}>
                <option value="">すべて</option>
                <option value="none">担当なし</option>
                {owners.map((o) => <option key={o}>{o}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs">
              時期
              <select name="w" defaultValue={query.w ?? ''} className={select}>
                <option value="">すべて</option>
                {months.map((m) => <option key={m}>{m}</option>)}
              </select>
            </label>
          </>
        ) : null}
        <Button type="submit" size="sm" variant="outline">絞り込む</Button>
      </form>

      {focus ? (
        <IdPanel id={focus} snap={snap} detail={focusRow ? (
          <CardDetail row={focusRow} snap={snap} access={access} token={token} docRefs={docRefs.get(focus)} planPath={planPaths.get(focus)} />
        ) : null} />
      ) : null}
      {view === 'closed' ? <ClosedTable snap={snap} q={q} /> : (
        <>
          <TodayPanel snap={snap} />
          <FacetShell
            main={<RankTable rows={visible} snap={snap} access={access} token={token} docRefs={docRefs} planPaths={planPaths} />}
            rail={rail}
          />
        </>
      )}
    </>
  );
}
