// 演習記録の書き出しと復元。入れるのは問題 ID と進み具合だけ（問題文・解答文・個人の情報は入れない）。
import { toReviewEntry, deviceToday, parseReview, type ReviewEntry } from "./review";
import { parseCount, parseTally, parseWrongIds, quizStorageKeys, readStored, type QuizStorage, type Tally } from "./storage";

const BACKUP_FORMAT = "doboku-note.quiz-records";
const BACKUP_VERSION = 1;
export const BACKUP_MAX_BYTES = 512 * 1024;
/** @public tests/quiz-study-tools.test.mjs が上限の境目を試す */
export const BACKUP_MAX_ITEMS = 5000;

export type QuizRecords = { wrong: string[]; tally: Tally; completions: number; review: ReviewEntry[] };

export function readRecords(storage: () => QuizStorage, exam: string): QuizRecords {
  const keys = quizStorageKeys(exam);
  return {
    wrong: parseWrongIds(readStored(storage, keys.wrong)),
    tally: parseTally(readStored(storage, keys.tally)),
    completions: parseCount(readStored(storage, keys.completions)),
    review: parseReview(readStored(storage, keys.review)),
  };
}

export function createBackup(exam: string, records: QuizRecords, today: string = deviceToday()): string {
  return JSON.stringify({ format: BACKUP_FORMAT, version: BACKUP_VERSION, exam, savedOn: today, records });
}

export type ParsedBackup =
  | { ok: true; records: QuizRecords; retired: number }
  | { ok: false; error: string };

const fail = (error: string): ParsedBackup => ({ ok: false, error });
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isCount = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const hasDuplicate = (ids: readonly string[]) => new Set(ids).size !== ids.length;

/** 壊れたファイルは全体を断る。いまの問題データに無い ID は除き、件数を返す */
export function parseBackup(text: string, exam: string, known: ReadonlySet<string>): ParsedBackup {
  if (new TextEncoder().encode(text).length > BACKUP_MAX_BYTES) return fail("ファイルが大きすぎます。");
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    return fail("ファイルが壊れているか、JSON ではありません。");
  }
  if (!isObject(file) || file.format !== BACKUP_FORMAT) return fail("演習記録のファイルではありません。");
  if (file.version !== BACKUP_VERSION) return fail("対応していない版のファイルです。");
  if (file.exam !== exam) return fail("別の試験の記録です。その試験の演習ページで読み込んでください。");
  const r = file.records;
  const broken = "ファイルの中身が壊れています。";
  if (!isObject(r) || !Array.isArray(r.wrong) || !Array.isArray(r.review) || !isObject(r.tally) || !isCount(r.completions)) {
    return fail(broken);
  }
  if (r.wrong.length > BACKUP_MAX_ITEMS || r.review.length > BACKUP_MAX_ITEMS) return fail("件数が多すぎます。");
  if (!r.wrong.every((id): id is string => typeof id === "string" && id !== "")) return fail(broken);
  const review = r.review.map(toReviewEntry);
  if (!review.every((e): e is ReviewEntry => e !== null)) return fail(broken);
  const { answered, correct } = r.tally;
  if (!isCount(answered) || !isCount(correct) || correct > answered) return fail(broken);
  if (hasDuplicate(r.wrong) || hasDuplicate(review.map((e) => e.id))) return fail("同じ問題が重複しています。");

  const retired = new Set([...r.wrong, ...review.map((e) => e.id)].filter((id) => !known.has(id)));
  return {
    ok: true,
    retired: retired.size,
    records: {
      wrong: r.wrong.filter((id) => known.has(id)),
      tally: { answered, correct },
      completions: r.completions,
      review: review.filter((e) => known.has(e.id)),
    },
  };
}

/** 足す: 問題は合わせる（同じ問題は日付の新しい印）。累計と回数は多い方（自分の書き出しを戻しても倍にならない） */
export function mergeRecords(current: QuizRecords, incoming: QuizRecords): QuizRecords {
  const review = new Map(current.review.map((e) => [e.id, e]));
  for (const e of incoming.review) {
    const mine = review.get(e.id);
    if (!mine || e.at > mine.at) review.set(e.id, e);
  }
  return {
    wrong: [...new Set([...current.wrong, ...incoming.wrong])],
    tally: incoming.tally.answered > current.tally.answered ? incoming.tally : current.tally,
    completions: Math.max(current.completions, incoming.completions),
    review: [...review.values()],
  };
}

/** まとめて書く。途中で書けなくなったら元の値へ戻して false */
export function writeRecords(storage: () => QuizStorage, exam: string, records: QuizRecords): boolean {
  const keys = quizStorageKeys(exam);
  const values: [string, string][] = [
    [keys.wrong, JSON.stringify(records.wrong)],
    [keys.tally, JSON.stringify(records.tally)],
    [keys.completions, String(records.completions)],
    [keys.review, JSON.stringify(records.review)],
  ];
  const before: [string, string | null][] = [];
  try {
    const s = storage();
    for (const [key] of values) before.push([key, s.getItem(key)]);
    for (const [key, value] of values) s.setItem(key, value);
    return true;
  } catch {
    for (const [key, value] of before) {
      try {
        if (value === null) storage().removeItem(key);
        else storage().setItem(key, value);
      } catch {
        /* 戻せない値があっても残りは戻す */
      }
    }
    return false;
  }
}
