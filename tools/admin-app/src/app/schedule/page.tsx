import Link from 'next/link';
import { join } from 'node:path';
import { DataTable, DetailList, DetailSheet, DetailText, FilterSelect, StatusBadge, type DataTableColumn, type DataTableRow, type Tone, type UpTo5, TableBody, TableCell, TableFrame, TableHead, TableHeader, TableRow } from '@/components/admin';
import { Section, Stack } from '@/components/layout';
import { Notice } from '@/components/list-page';
import { PageHead } from '@/components/ui';
import { findRepoRoot } from '@/lib/repo-root';
import {
  scheduleBoard,
  buildMonthMatrix,
  groupByDay,
  weekdayLabel,
  todayJst,
  type ScheduleEventView,
  type ScheduleChannel,
  type ScheduleDomain,
  DOMAINS,
} from '@/lib/schedule';

export const dynamic = 'force-dynamic';

/**
 * /schedule — 予約・計画・期日の横断ビュー（読み取り専用）。月の格子は例外の画面（表の型に載せない）。
 *
 * データは scripts/lib/schedule-events.mjs の collectScheduleEvents を @/lib/schedule 経由で
 * 読むだけ。書き込みUI・予約操作・カレンダー編集はここに一切実装しない（admin は読み取り専用）。
 *
 * `dom`（領域: 試験/商品/SNS/開発/経営）と `ch`（チャネル）で絞り込む。適用範囲: 凡例は常に全チャネルを出し、
 * 読めないデータ元は絞り込みに関係なく知らせる。月グリッド・日別ドリルダウン・
 * 超過一覧（YouTube 集約行含む）は ch でフィルタする。
 */

type Query = { m?: string; d?: string; ch?: string; dom?: string };

const CHANNEL_ORDER: ScheduleChannel[] = ['exam', 'note', 'kindle', 'coconala', 'x', 'instagram', 'youtube', 'video', 'todo', 'experiment', 'review'];
const CHANNEL_LABEL: Record<ScheduleChannel, string> = {
  exam: '試験',
  note: 'note',
  kindle: 'Kindle',
  coconala: 'ココナラ',
  x: 'X',
  instagram: 'Instagram',
  youtube: 'YouTube',
  video: '動画パック',
  todo: 'TODO',
  experiment: '実験',
  review: 'レビュー',
};
const STATUS_LABEL: Record<ScheduleEventView['status'], string> = {
  planned: '予定',
  reserved: '予約済み',
  posted: '投稿済み',
  overdue: '超過',
};
const STATUS_TONE: Record<ScheduleEventView['status'], Tone> = {
  planned: 'neutral',
  reserved: 'info',
  posted: 'good',
  overdue: 'bad',
};
const SOURCE_CHANNEL: Record<ScheduleEventView['sourceId'], ScheduleChannel> = {
  'exam-calendar': 'exam',
  'x-campaign': 'x',
  'x-status': 'x',
  'ig-status': 'instagram',
  'youtube-schedule': 'youtube',
  backlog: 'todo',
  'note-articles': 'note',
  'kindle-catalog': 'kindle',
  'coconala-catalog': 'coconala',
  'video-status': 'video',
  experiments: 'experiment',
  'business-review': 'review',
};
const WEEK_HEADERS = ['月', '火', '水', '木', '金', '土', '日'];
const OVERDUE_COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'date', label: '日付' },
  { key: 'channel', label: 'チャネル' },
  { key: 'label', label: '内容', wrap: true },
];

const DAY_COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'time', label: '時刻' },
  { key: 'channel', label: 'チャネル' },
  { key: 'status', label: '状態' },
  { key: 'label', label: '内容', wrap: true },
];

function isValidMonth(v: string | undefined): v is string {
  return !!v && /^\d{4}-\d{2}$/.test(v);
}
function isValidDay(v: string | undefined): v is string {
  return !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
}
function isValidDomain(v: string | undefined): v is ScheduleDomain {
  return !!v && DOMAINS.some((d) => d.id === v);
}
function isValidChannel(v: string | undefined): v is ScheduleChannel {
  return !!v && (CHANNEL_ORDER as string[]).includes(v);
}

/** 年またぎ対応の月シフト（Date.UTC のオーバーフローに任せる。buildMonthMatrix と同じ手法）。 */
function shiftMonth(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function href(q: Query, patch: Partial<Query>): string {
  const merged = { ...q, ...patch };
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(merged)) if (value) params.set(key, value);
  const search = params.toString();
  return search ? `/schedule?${search}` : '/schedule';
}

function vscodeLink(relPath: string): string {
  return `vscode://file/${join(findRepoRoot(), relPath).replace(/\\/g, '/')}`;
}

/** 凡例（色とチャネル名）。読めないデータ元があれば先に知らせる（ch フィルタの影響を受けない） */
function Legend({ board }: { board: Awaited<ReturnType<typeof scheduleBoard>> }) {
  const failed = board.sources.filter((s) => !s.ok);
  return (
    <>
      {failed.length > 0 && (
        <Notice tone="bad" label="確認できない">
          <DetailSheet trigger={<span className="underline">{failed.length} 件のデータを読めなかった</span>} title="読めなかったデータ">
            <DetailText title="内容" items={failed.flatMap((s) => s.errors.map((e) => `${CHANNEL_LABEL[SOURCE_CHANNEL[s.id]]}: ${e.message}`))} />
          </DetailSheet>
        </Notice>
      )}
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {CHANNEL_ORDER.filter((ch) => ch !== 'exam').map((ch) => (
          <span key={ch} className="inline-flex items-center gap-1">
            <span className={`ch-dot ${ch}`} />
            {CHANNEL_LABEL[ch]}
          </span>
        ))}
        <span className="text-destructive">!数字 は超過</span>
      </div>
    </>
  );
}

function MonthNav({ month, query }: { month: string; query: Query }) {
  const [y, m] = month.split('-').map(Number);
  const today = todayJst();
  return (
    <div className="schedule-nav">
      <Link href={href(query, { m: shiftMonth(month, -1) })}>‹ 前月</Link>
      <span className="schedule-nav-current">{y}年{m}月</span>
      <Link href={href(query, { m: today.slice(0, 7), d: undefined })}>今日</Link>
      <Link href={href(query, { m: shiftMonth(month, 1) })}>翌月 ›</Link>
    </div>
  );
}

function MonthGrid({ month, events, query, today }: { month: string; events: ScheduleEventView[]; query: Query; today: string }) {
  const rows = buildMonthMatrix(month);
  const byDay = groupByDay(events);
  return (
    <TableFrame tableClassName="table-fixed min-w-[640px]">
      <TableHeader>
        <TableRow>{WEEK_HEADERS.map((w) => <TableHead key={w}>{w}</TableHead>)}</TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row, ri) => (
          <TableRow key={ri}>
            {row.map((dateKey, ci) => {
              if (!dateKey) return <TableCell key={ci}><div className="schedule-cell-empty" /></TableCell>;
              const dayEvents = byDay.get(dateKey) ?? [];
              const examEvents = dayEvents.filter((e) => e.kind === 'exam');
              const others = dayEvents.filter((e) => e.kind !== 'exam');
              const overdueNonYoutube = dayEvents.filter((e) => e.status === 'overdue' && e.channel !== 'youtube').length;
              const counts = new Map<ScheduleChannel, number>();
              for (const e of others) counts.set(e.channel, (counts.get(e.channel) ?? 0) + 1);
              const dayNum = Number(dateKey.slice(-2));
              const isToday = dateKey === today;
              return (
                <TableCell key={ci} className="align-top whitespace-normal">
                  <Link className="schedule-cell" href={href(query, { d: dateKey })}>
                    <span className={'schedule-day-num' + (isToday ? ' is-today' : '')}>{dayNum}</span>
                    {examEvents.map((e) => (
                      <span key={e.id} className="schedule-exam-pill">{e.label}</span>
                    ))}
                    {others.length ? (
                      <span className="schedule-badges">
                        {[...counts.entries()].map(([channel, n]) => (
                          <span key={channel} className="schedule-badge">
                            <span className={`ch-dot ${channel}`} />
                            <span className="label">{n}</span>
                          </span>
                        ))}
                        {overdueNonYoutube > 0 ? (
                          <span className="schedule-overdue-flag">{`!${overdueNonYoutube}`}</span>
                        ) : null}
                      </span>
                    ) : null}
                  </Link>
                </TableCell>
              );
            })}
          </TableRow>
        ))}
      </TableBody>
    </TableFrame>
  );
}

function DayDrilldown({ day, events }: { day: string; events: ScheduleEventView[] }) {
  const sorted = [...events].sort((a, b) => (a.time ?? '99:99').localeCompare(b.time ?? '99:99'));
  return (
    <Section title={`${day}（${weekdayLabel(day)}）の内訳`}>
      {sorted.length ? (
        <DataTable
          columns={DAY_COLUMNS}
          rows={sorted.map(
            (e): DataTableRow => ({
              id: e.id,
              values: {
                time: e.time ?? '終日',
                channel: CHANNEL_LABEL[e.channel],
                status: STATUS_LABEL[e.status],
                label: e.label,
              },
              cells: {
                time: <span className="font-mono">{e.time ?? '終日'}</span>,
                channel: <><span className={`ch-dot ${e.channel}`} /> {CHANNEL_LABEL[e.channel]}</>,
                status: <StatusBadge tone={STATUS_TONE[e.status]}>{STATUS_LABEL[e.status]}</StatusBadge>,
                label: (
                  <DetailSheet trigger={e.label} title={e.label} description={`${e.date}${e.time ? ` ${e.time}` : ''}`}>
                    <DetailList
                      items={[
                        { label: '内容', value: e.detail },
                        { label: '記録の場所', value: <a href={vscodeLink(e.sourcePath)} className="font-mono text-xs">{e.sourcePath}</a> },
                      ]}
                    />
                  </DetailSheet>
                ),
              },
            }),
          )}
        />
      ) : (
        <p className="m-0 text-sm">この日の予定はありません</p>
      )}
    </Section>
  );
}

function OverdueCard({
  month,
  events,
  allEvents,
  showYoutube,
}: {
  month: string;
  events: ScheduleEventView[];
  /** YouTube 集約行専用：月フィルタ前の全期間（DN-0131 は特定の月に属さない横断の懸念のため）。 */
  allEvents: ScheduleEventView[];
  showYoutube: boolean;
}) {
  const overdue = events
    .filter((e) => e.status === 'overdue' && e.channel !== 'youtube')
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? ''));
  const ytOverdue = showYoutube ? allEvents.filter((e) => e.channel === 'youtube' && e.status === 'overdue') : [];
  const ytOldest = ytOverdue.length ? ytOverdue.reduce((min, e) => (e.date < min ? e.date : min), ytOverdue[0].date) : null;
  if (!overdue.length && !ytOverdue.length) {
    return (
      <Section title={`${month} の超過`}>
        <p className="m-0 text-sm">超過はありません</p>
      </Section>
    );
  }
  return (
    <Section title={`${month} の超過`}>
      <DataTable
        columns={OVERDUE_COLUMNS}
        rows={[
          ...(ytOverdue.length
            ? [
                {
                  id: 'youtube-aggregate',
                  values: { date: ytOldest, channel: 'YouTube', label: '公開の予約時刻を過ぎて、公開を確かめていない動画' },
                  cells: {
                    date: <span className="font-mono">{ytOldest} 〜</span>,
                    channel: <><span className="ch-dot youtube" /> YouTube</>,
                    label: (
                      <span className="schedule-yt-aggregate">
                        公開の予約時刻を過ぎて、公開を確かめていない動画が <strong>{ytOverdue.length}件</strong>
                      </span>
                    ),
                  },
                } satisfies DataTableRow,
              ]
            : []),
          ...overdue.map((e): DataTableRow => ({
            id: e.id,
            values: { date: `${e.date}${e.time ? ` ${e.time}` : ''}`, channel: CHANNEL_LABEL[e.channel], label: e.label },
            cells: {
              date: <span className="font-mono">{e.date}{e.time ? ` ${e.time}` : ''}</span>,
              channel: <><span className={`ch-dot ${e.channel}`} /> {CHANNEL_LABEL[e.channel]}</>,
              label: (
                <DetailSheet trigger={e.label} title={e.label} description={e.date}>
                  <DetailList items={[{ label: '記録の場所', value: <a href={vscodeLink(e.sourcePath)} className="font-mono text-xs">{e.sourcePath}</a> }]} />
                </DetailSheet>
              ),
            },
          })),
        ]}
      />
    </Section>
  );
}

export default async function SchedulePage({ searchParams }: { searchParams: Promise<Query> }) {
  const raw = await searchParams;
  const today = todayJst();
  const month = isValidMonth(raw.m) ? raw.m : today.slice(0, 7);
  const day = isValidDay(raw.d) ? raw.d : undefined;
  const channel = isValidChannel(raw.ch) ? raw.ch : undefined;
  const domain = isValidDomain(raw.dom) ? raw.dom : undefined;
  const query: Query = { m: month, d: day, ch: channel, dom: domain };

  const board = await scheduleBoard(month);
  // 領域（dom）とチャネル（ch）は重ねて絞り込める
  const pick = (e: ScheduleEventView) => (!domain || e.domain === domain) && (!channel || e.channel === channel);
  const monthEvents = board.events.filter(pick);
  const dayEvents = day ? board.allEvents.filter((e) => e.date === day) : [];

  return (
    <>
      <PageHead title="スケジュール" />
      <Stack>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <FilterSelect
            label="領域"
            options={[
              { label: 'すべて', href: href(query, { dom: undefined, ch: undefined }), active: !domain },
              ...DOMAINS.map((d) => ({ label: d.label, href: href(query, { dom: d.id, ch: undefined }), active: domain === d.id })),
            ]}
          />
          <FilterSelect
            label="チャネル"
            options={[
              { label: 'すべて', href: href(query, { ch: undefined }), active: !channel },
              ...CHANNEL_ORDER.map((ch) => ({ label: CHANNEL_LABEL[ch], href: href(query, { ch }), active: channel === ch })),
            ]}
          />
        </div>
        <MonthNav month={month} query={query} />
        <Legend board={board} />
        <MonthGrid month={month} events={monthEvents} query={query} today={today} />
        {day ? <DayDrilldown day={day} events={dayEvents.filter(pick)} /> : null}
        <OverdueCard
          month={month}
          events={monthEvents}
          allEvents={board.allEvents}
          showYoutube={(!channel || channel === 'youtube') && (!domain || domain === 'sns')}
        />
      </Stack>
    </>
  );
}
