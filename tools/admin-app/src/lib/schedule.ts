import { findRepoRoot } from './repo-root';
// schedule-events.mjs / jst-date.mjs は .d.ts を持たないが、allowJs の JSDoc 推論で
// 型は解決できるため @ts-expect-error は不要（todo.ts の backlog-lib.mjs import と同じ扱い）。
// 戻り値は下の interface へ手動で当て直す（アダプタ層のここだけの責務）。
import {
  collectScheduleEvents as collectScheduleEventsImpl,
  buildMonthMatrix as buildMonthMatrixImpl,
  groupByDay as groupByDayImpl,
  summarize as summarizeImpl,
  weekdayLabel as weekdayLabelImpl,
  DOMAINS as DOMAINS_IMPL,
} from '../../../../scripts/lib/schedule-events.mjs';
import { todayJst as todayJstImpl } from '../../../../scripts/lib/jst-date.mjs';

/**
 * schedule.ts — admin `/schedule` 用アダプタ（読み取り専用）。
 *
 * 写像ロジックは一切ここに書かない。集約は scripts/lib/schedule-events.mjs の
 * collectScheduleEvents が唯一の実装（パーサ二重実装禁止・CLAUDE.md §7・.claude/rules/code.md）。
 * ここはフィルタ（月）と型付けだけを行うアダプタに徹する。
 */

export type ScheduleChannel =
  | 'exam' | 'x' | 'instagram' | 'youtube' | 'todo'
  | 'note' | 'kindle' | 'coconala' | 'video' | 'experiment' | 'review';
export type ScheduleKind = 'exam' | 'post' | 'plan-slot' | 'todo-due' | 'publish' | 'check';
export type ScheduleDomain =
  | 'exam' | 'strategy' | 'plan' | 'product' | 'affiliate' | 'site' | 'sns' | 'material' | 'ops';
export type ScheduleStatus = 'planned' | 'reserved' | 'posted' | 'overdue';
export type ScheduleSourceId =
  | 'exam-calendar'
  | 'x-campaign'
  | 'x-status'
  | 'ig-status'
  | 'youtube-schedule'
  | 'backlog'
  | 'note-articles'
  | 'kindle-catalog'
  | 'coconala-catalog'
  | 'video-status'
  | 'experiments'
  | 'business-review';

export interface ScheduleEventView {
  id: string;
  date: string;
  time: string | null;
  channel: ScheduleChannel;
  kind: ScheduleKind;
  domain: ScheduleDomain;
  status: ScheduleStatus;
  label: string;
  detail: string | null;
  /** 管理番号（DN-####・EXP-###） */
  code?: string;
  sourceId: ScheduleSourceId;
  sourcePath: string;
  ref: string;
}

export interface SourceReportView {
  id: ScheduleSourceId;
  label: string;
  path: string;
  ok: boolean;
  count: number;
  dateless: number;
  legacy: number;
  errors: Array<{ path: string; message: string }>;
}

export interface ScheduleBoard {
  /** 指定月にフィルタ済みのイベント（月グリッド・日別ドリルダウン用）。 */
  events: ScheduleEventView[];
  /**
   * 全期間（未フィルタ）のイベント。YouTube の超過は特定の月に属さない横断の懸念（DN-0131）
   * なので、健全性ストリップ・超過一覧カードの YouTube 集計だけはここから計算する。
   */
  allEvents: ScheduleEventView[];
  sources: SourceReportView[];
  generatedAt: string;
}

/** 月表示補助。純関数（fs 禁止）を schedule-events.mjs からそのまま素通しする。 */
export function buildMonthMatrix(monthKey: string): (string | null)[][] {
  return buildMonthMatrixImpl(monthKey) as (string | null)[][];
}

export function groupByDay(events: ScheduleEventView[]): Map<string, ScheduleEventView[]> {
  return groupByDayImpl(events) as Map<string, ScheduleEventView[]>;
}

export function summarize(events: ScheduleEventView[]): Record<string, Record<string, number>> {
  return summarizeImpl(events) as Record<string, Record<string, number>>;
}

export function weekdayLabel(dateKey: string): string {
  return weekdayLabelImpl(dateKey) as string;
}

/** JST の「今日」（'YYYY-MM-DD'）。日付ロジックの真実源は scripts/lib/jst-date.mjs。 */
export function todayJst(): string {
  return todayJstImpl() as string;
}

/**
 * 指定月（'YYYY-MM'）のスケジュールを集約する。
 * ソース健全性（sources）は月フィルタ前の全期間の値をそのまま返す
 * （schedule-view.mjs CLI と同じ設計＝健全性は「ソース全体」の話、月は「見る範囲」の話）。
 */
export async function scheduleBoard(month: string): Promise<ScheduleBoard> {
  const { events, sources, generatedAt } = (await collectScheduleEventsImpl(findRepoRoot())) as {
    events: ScheduleEventView[];
    sources: SourceReportView[];
    generatedAt: string;
  };
  const monthEvents = events.filter((e) => e.date.startsWith(month));
  return { events: monthEvents, allEvents: events, sources, generatedAt };
}

/** 予定の領域（試験＋事業の領域）。定義は schedule-events.mjs の DOMAINS（正本 domains.json）。 */
export const DOMAINS = DOMAINS_IMPL as { id: ScheduleDomain; label: string }[];

/** 領域の直近の予定（今日以降・投稿済みを除く）。各領域ページの「次の予定」に使う。 */
export async function upcomingEvents(domain: ScheduleDomain, limit = 5): Promise<ScheduleEventView[]> {
  const { events } = (await collectScheduleEventsImpl(findRepoRoot())) as { events: ScheduleEventView[] };
  const today = todayJst();
  return events.filter((e) => e.domain === domain && e.date >= today && e.status !== 'posted').slice(0, limit);
}
