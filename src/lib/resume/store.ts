import { quizStorageKeys } from '@/lib/quiz/storage';

// 「前回の続き」の端末内記録（localStorage）。残すのは記事の ID・見出し（設問）の ID・版・時刻だけで、外部へは送らない。
// URL・題名・検索した言葉・答案・正誤は入れない（題名と行き先は /resume/<資格>.json から引き直し、一覧に無い ID は開かない）。
// 演習の正誤・復習の予定（src/lib/quiz/storage.ts の dnq:*）とは別の鍵で、履歴を消しても演習の記録は残る。
import type { QuizStorage } from '@/lib/quiz/storage';

export const RESUME_KEY = 'dn:resume:v1';
export const RESUME_OFF_KEY = 'dn:resume:off';
const RESUME_MAX = 20;
export const RESUME_DAYS = 90;
const DAY = 86_400_000;

export interface ResumeEntry {
  /** 資格（categories.json の slug） */
  readonly c: string;
  /** 記事の slug */
  readonly s: string;
  /** 見出しの ID（過去問は設問） */
  readonly h?: string;
  /** 記事の版（設問の並びが変わったら見出しへは戻さない） */
  readonly r: string;
  /** 最後に読んだ時刻（ミリ秒） */
  readonly t: number;
  /** 最後の設問まで進んだ */
  readonly d?: 1;
}

type Store = () => QuizStorage;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const HEADING = /^[^\s<>"'&#?/\\]{1,120}$/;

function toEntry(value: unknown, now: number): ResumeEntry | null {
  if (typeof value !== 'object' || value === null) return null;
  const { c, s, h, r, t, d } = value as Record<string, unknown>;
  if (typeof c !== 'string' || !SLUG.test(c) || typeof s !== 'string' || !SLUG.test(s) || !s.startsWith(`${c}-`)) return null;
  if (typeof r !== 'string' || !/^[a-z0-9]{0,12}$/.test(r)) return null;
  // 未来の時刻（時計のずれ・壊れた値）と期限切れは捨てる
  if (typeof t !== 'number' || !Number.isFinite(t) || t > now + DAY || t < now - RESUME_DAYS * DAY) return null;
  return { c, s, r, t, ...(typeof h === 'string' && HEADING.test(h) ? { h } : {}), ...(d === 1 ? { d: 1 as const } : {}) };
}

/** 新しい順。壊れた値・旧版・期限切れは無いものとして扱う */
export function readResume(storage: Store, now = Date.now()): ResumeEntry[] {
  try {
    if (storage().getItem(RESUME_OFF_KEY)) return [];
    const value: unknown = JSON.parse(storage().getItem(RESUME_KEY) ?? 'null');
    if (!Array.isArray(value)) return [];
    const seen = new Set<string>();
    return value
      .map((v) => toEntry(v, now))
      .filter((e): e is ResumeEntry => e !== null)
      .sort((a, b) => b.t - a.t)
      .filter((e) => !seen.has(e.s) && Boolean(seen.add(e.s)))
      .slice(0, RESUME_MAX);
  } catch {
    return [];
  }
}

/** 1 件を先頭へ。書く直前に読み直すので、別のタブの記録を消さない。保存できない環境では何もしない */
export function saveResume(storage: Store, entry: ResumeEntry, now = Date.now()): boolean {
  try {
    if (storage().getItem(RESUME_OFF_KEY)) return false;
    const clean = toEntry(entry, now);
    if (!clean) return false;
    const rest = readResume(storage, now).filter((e) => e.s !== clean.s);
    storage().setItem(RESUME_KEY, JSON.stringify([clean, ...rest].slice(0, RESUME_MAX)));
    return true;
  } catch {
    return false;
  }
}

export function removeResume(storage: Store, slug: string): void {
  try {
    const rest = readResume(storage).filter((e) => e.s !== slug);
    if (rest.length) storage().setItem(RESUME_KEY, JSON.stringify(rest));
    else storage().removeItem(RESUME_KEY);
  } catch { /* 消せない環境では画面の表示だけ消える */ }
}

/** 続きの記録を消す。途中で止めた演習も続きに出すので、その組（quizExams の試験）も一緒に消す。正誤と復習の記録は残す */
export function clearResume(storage: Store, quizExams: readonly string[] = []): void {
  for (const key of [RESUME_KEY, ...quizExams.map((exam) => quizStorageKeys(exam).quick)]) {
    try { storage().removeItem(key); } catch { /* 同上 */ }
  }
}

export function resumeEnabled(storage: Store): boolean {
  try { return !storage().getItem(RESUME_OFF_KEY); } catch { return false; }
}

/** 「再開履歴を保存しない」。止めるときは残っている履歴も消す */
export function setResumeEnabled(storage: Store, on: boolean): boolean {
  try {
    if (on) storage().removeItem(RESUME_OFF_KEY);
    else {
      storage().setItem(RESUME_OFF_KEY, '1');
      storage().removeItem(RESUME_KEY);
    }
    return true;
  } catch {
    return false;
  }
}
