// 自信度と次に解く日（端末内だけ）。日付は端末の暦の YYYY-MM-DD で持つ。

type Confidence = "sure" | "unsure";
export type ReviewEntry = {
  id: string;
  /** null は不明 */
  confidence: Confidence | null;
  /** 次に解く日。null は指定なし */
  due: string | null;
  /** 最後に付けた日 */
  at: string;
};

export const REVIEW_OFFSETS = [
  { days: 1, label: "明日" },
  { days: 3, label: "3日後" },
  { days: 7, label: "1週間後" },
] as const;

/** 端末の今日（sv-SE の表記が YYYY-MM-DD） */
export const deviceToday = (now: Date = new Date()): string => now.toLocaleDateString("sv-SE");

const toUtc = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** @public tests/quiz-study-tools.test.mjs が直接試す */
export function isDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = toUtc(value);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
}

export const addDays = (day: string, days: number): string =>
  new Date(toUtc(day) + days * 86_400_000).toISOString().slice(0, 10);

type DueState = { kind: "none" | "today" | "upcoming" | "overdue"; days: number };

/** @public tests/quiz-study-tools.test.mjs が直接試す */
export function dueState(due: string | null, today: string): DueState {
  if (!due) return { kind: "none", days: 0 };
  const days = Math.round((toUtc(due) - toUtc(today)) / 86_400_000);
  if (days === 0) return { kind: "today", days: 0 };
  return days < 0 ? { kind: "overdue", days: -days } : { kind: "upcoming", days };
}

export function toReviewEntry(value: unknown): ReviewEntry | null {
  const v = value as Partial<ReviewEntry> | null;
  if (!v || typeof v.id !== "string" || v.id === "" || !isDay(v.at)) return null;
  if (v.confidence !== null && v.confidence !== "sure" && v.confidence !== "unsure") return null;
  if (v.due !== null && !isDay(v.due)) return null;
  return { id: v.id, confidence: v.confidence, due: v.due, at: v.at };
}

/** 壊れた行は捨て、同じ ID は後の行を残す */
export function parseReview(raw: string | null): ReviewEntry[] {
  try {
    const value: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(value)) return [];
    const byId = new Map<string, ReviewEntry>();
    for (const row of value) {
      const entry = toReviewEntry(row);
      if (entry) byId.set(entry.id, entry);
    }
    return [...byId.values()];
  } catch {
    return [];
  }
}

/** 解き直したら、期日が来た（または期日のない）印は外す。先の日の予定は残す */
export function afterAnswer(entries: readonly ReviewEntry[], id: string, today: string): ReviewEntry[] {
  return entries.filter((e) => e.id !== id || (e.due !== null && e.due > today));
}

/** 印を付ける・変える。自信度も期日も無くなれば消す */
export function markEntry(
  entries: readonly ReviewEntry[],
  id: string,
  patch: Partial<Pick<ReviewEntry, "confidence" | "due">>,
  today: string,
): ReviewEntry[] {
  const current = entries.find((e) => e.id === id) ?? { id, confidence: null, due: null, at: today };
  const next = { ...current, ...patch, at: today };
  const rest = entries.filter((e) => e.id !== id);
  return next.confidence === null && next.due === null ? rest : [...rest, next];
}

export type ReviewItem = Omit<ReviewEntry, "at"> & { state: DueState };

const ORDER = { overdue: 0, today: 1, none: 2, upcoming: 3 } as const;

/** 復習リスト＝印を付けた問題と間違えた問題。期限超過（古い順）→今日→日付なし→これから */
export function reviewList(entries: readonly ReviewEntry[], wrongIds: Iterable<string>, today: string): ReviewItem[] {
  const byId = new Map<string, Omit<ReviewEntry, "at">>();
  for (const id of wrongIds) byId.set(id, { id, confidence: null, due: null });
  for (const { id, confidence, due } of entries) byId.set(id, { id, confidence, due });
  return [...byId.values()]
    .map((item) => ({ ...item, state: dueState(item.due, today) }))
    .sort((a, b) => ORDER[a.state.kind] - ORDER[b.state.kind] || (a.due ?? "").localeCompare(b.due ?? "") || a.id.localeCompare(b.id));
}
