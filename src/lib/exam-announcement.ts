/**
 * 合格発表・申込締切の案内を、閲覧時の日本時間で 直前・当日・後・延期/未確認 の 4 状態に分ける（純関数）。
 * 日付は config/exam-calendar.json から呼び出し側が渡す。日付だけで判定するので「発表された」とは言わない。
 */
export type AnnouncementPhase = 'before' | 'day' | 'after' | 'unconfirmed';
export type AnnouncementKind = 'result' | 'deadline';

export type AnnouncementInput = {
  kind: AnnouncementKind;
  label: string;
  /** 確定日 YYYY-MM-DD。未登録なら undefined */
  date?: string | undefined;
  /** 台帳の events[].status（延期・未確認） */
  status?: 'postponed' | 'unconfirmed' | 'cancelled' | undefined;
  /** 日付が未発表のときの公式の期間の文言（periods[].window） */
  window?: string | undefined;
  /** 記事の年度の日程がもう台帳に無い（翌年度の日付に替わった）ときの年度の表示。翌年の日付を今年度の案内に出さないため */
  replacedYearLabel?: string | undefined;
};

const DAY_MS = 86_400_000;

/** 日付 YYYY-MM-DD が属する年度（4月始まり） */
export function fiscalYearOf(date: string): number {
  const [year, month] = date.split('-').map(Number) as [number, number];
  return month >= 4 ? year : year - 1;
}

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

function dayStartMs(date: string | undefined): number {
  return date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(`${date}T00:00:00+09:00`) : NaN;
}

export function announcementPhase({ date, status }: Pick<AnnouncementInput, 'date' | 'status'>, now: number): AnnouncementPhase {
  const start = dayStartMs(date);
  if (status || !Number.isFinite(start)) return 'unconfirmed';
  if (now < start) return 'before';
  return now < start + DAY_MS ? 'day' : 'after';
}

/** 次に状態が変わる時刻。もう変わらないなら null */
export function nextPhaseChangeMs({ date, status }: Pick<AnnouncementInput, 'date' | 'status'>, now: number): number | null {
  const start = dayStartMs(date);
  if (status || !Number.isFinite(start)) return null;
  return [start, start + DAY_MS].find((at) => at > now) ?? null;
}

function formatDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  return `${year}年${month}月${day}日（${WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()]}）`;
}

/**
 * phase が null のときは静的書き出し・JavaScript 無効の既定文（いつ読んでも意味が通る形）。
 * officialFirst が true なら「公式ページで確認してください。」を先頭に置く。
 */
export function announcementMessage(input: AnnouncementInput, phase: AnnouncementPhase | null): { officialFirst: boolean; text: string } {
  const { kind, label, date, status, window } = input;
  const name = kind === 'deadline' ? `${label}日` : label;
  if (input.replacedYearLabel) return { officialFirst: true, text: `${input.replacedYearLabel}の${name}は過ぎています。` };
  if (status) return { officialFirst: true, text: `${label}の日付は、延期または未確認です。以前の予定日は使わず、公式の案内を待ってください。` };
  if (!Number.isFinite(dayStartMs(date))) {
    return { officialFirst: true, text: window ? `${label}は${window}の予定です。` : `${label}の日付は未確認です。` };
  }
  const when = formatDate(date as string);
  switch (phase) {
    case 'before':
      return { officialFirst: false, text: kind === 'deadline' ? `${name}は${when}です。` : `${name}は${when}の予定です。日程は変わることがあります。` };
    case 'day':
      return { officialFirst: true, text: kind === 'deadline' ? `今日（${when}）が${name}です。` : `今日（${when}）は${label}の予定日です。` };
    case 'after':
      return { officialFirst: true, text: kind === 'deadline' ? `${name}（${when}）を過ぎています。` : `${label}の予定日（${when}）を過ぎています。` };
    default:
      return { officialFirst: false, text: kind === 'deadline' ? `${name}は${when}です。この日を過ぎている場合や、変更がある場合があります。` : `${label}の予定日は${when}です。この日を過ぎている場合や、変更がある場合があります。` };
  }
}
