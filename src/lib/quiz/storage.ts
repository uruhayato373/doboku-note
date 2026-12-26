// 演習の端末内記録（localStorage）の読み書き。壊れた値・保存できない環境でも演習を止めない。
// 保存するのは間違えた問題の ID・累計の正誤数・完了回数・選んだ部門・中断した 3 問・復習の予定だけ（外部へは送らない）。

export type Tally = { answered: number; correct: number };

/** getItem/setItem/removeItem だけに依存する（テストは Map で代える） */
export type QuizStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function quizStorageKeys(exam: string) {
  return {
    wrong: `dnq:${exam}:wrong`,
    tally: `dnq:${exam}:tally`,
    completions: `dnq:${exam}:completions`,
    specialty: `dnq:${exam}:specialty`,
    quick: `dnq:${exam}:quick`,
    review: `dnq:${exam}:review`,
  } as const;
}

function parseJson(raw: string | null): unknown {
  try {
    return raw == null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
}

export function parseWrongIds(raw: string | null): string[] {
  const value = parseJson(raw);
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((id): id is string => typeof id === "string" && id !== ""))];
}

const isCount = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;

export function parseTally(raw: string | null): Tally {
  const value = parseJson(raw) as Partial<Tally> | null;
  if (!value || !isCount(value.answered) || !isCount(value.correct) || value.correct > value.answered) {
    return { answered: 0, correct: 0 };
  }
  return { answered: value.answered, correct: value.correct };
}

export function parseCount(raw: string | null): number {
  const n = Number(raw ?? "0");
  return isCount(n) ? n : 0;
}

/** 読めない環境（プライベートモード等）は null */
export function readStored(storage: () => QuizStorage, key: string): string | null {
  try {
    return storage().getItem(key);
  } catch {
    return null;
  }
}

/** 保存できたか。保存不可でも演習は続けられるので、呼び出し側は無視してよい */
export function writeStored(storage: () => QuizStorage, key: string, value: string): boolean {
  try {
    storage().setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/** この端末に記録を保存できるか（試しに書いて消す） */
export function canStore(storage: () => QuizStorage): boolean {
  try {
    storage().setItem("dnq:probe", "1");
    storage().removeItem("dnq:probe");
    return true;
  } catch {
    return false;
  }
}

/** 完了を 1 回足して返す。fallback は保存できない環境で画面が持っている回数 */
export function addCompletion(storage: () => QuizStorage, key: string, fallback: number): number {
  const next = Math.max(parseCount(readStored(storage, key)), fallback) + 1;
  writeStored(storage, key, String(next));
  return next;
}

export function clearQuizRecords(storage: () => QuizStorage, exam: string): void {
  for (const key of Object.values(quizStorageKeys(exam))) {
    try {
      storage().removeItem(key);
    } catch {
      /* 消せない環境では画面の表示だけ戻す */
    }
  }
}
