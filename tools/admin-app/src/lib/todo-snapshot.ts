import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { findRepoRoot } from './repo-root';
import { parseBacklog } from '../../../../scripts/lib/backlog-lib.mjs';
import { backlogBoard } from '../../../../scripts/lib/backlog-board.mjs';
import { ledgerPaths, otherOwners, validateLedger } from '../../../../scripts/lib/backlog-transaction.mjs';
import { ledgerVersion, readLedger, writeAvailable, WRITE_ENV } from '../../../../scripts/lib/backlog-admin-write.mjs';
import { readDataset } from '../../../../scripts/lib/dataset-io.mjs';
import { todayJst } from '../../../../scripts/lib/jst-date.mjs';

/**
 * todo-snapshot.ts — タスク画面 1 回分の読み取り（DN-1482）。
 * 一覧・詳細・今日の判断・保存の版は、必ずこの 1 つの結果から描く（別の時点の台帳を混ぜない）。
 * 集計と順位は scripts/lib/backlog-board.mjs（CLI と同じ関数）。ここは読むことと、読めなかった理由を返すことだけ。
 * git は状態を読むだけ（--no-optional-locks。fetch・pull・index の更新はしない）。
 */

export interface LedgerEvent {
  id: string; at?: string; task?: string; outcome?: string; executor?: string; session?: string; note?: string;
  verification?: string; commit?: string; into?: string; previousId?: string; reopenWhen?: string; effectDue?: string;
  changes?: Record<string, unknown>;
}
export interface OpenCard {
  id: string; title: string; body: string; tier: string; kind: string | null; domain: string | null; when: string | null;
  due: string | null; wip: boolean; wait: string | null; resume: string | null; verify: string | null; filed: string | null; line: number;
}
type Board = ReturnType<typeof backlogBoard>;
export interface GitState { branch: string | null; commit: string | null; dirty: string[]; error: string | null }
export type Snapshot =
  | { ok: false; error: string; readAt: string }
  | {
      ok: true; readAt: string; today: string; version: string; git: GitState; board: Board; cards: OpenCard[];
      entries: LedgerEvent[]; claims: { id: string; owner: string; session?: string; branch?: string | null; startedAt?: string }[];
    };

const state = globalThis as unknown as { __backlogWrite?: { token: string; seen: Set<string>; common?: string } };
/** 保存の合言葉と処理済みの送信番号。管理画面のプロセスが生きている間だけ持つ。 */
export function writeState() {
  state.__backlogWrite ??= { token: randomBytes(24).toString('hex'), seen: new Set() };
  return state.__backlogWrite;
}
export const writeEnabled = () => process.env[WRITE_ENV] === '1';

const git = (root: string, ...args: string[]) =>
  execFileSync('git', ['--no-optional-locks', ...args], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

export function gitCommonDir(root: string): string {
  const s = writeState();
  s.common ??= git(root, 'rev-parse', '--path-format=absolute', '--git-common-dir');
  return s.common;
}

function gitState(root: string, paths: string[]): GitState {
  try {
    const out = git(root, 'status', '--porcelain=v2', '--branch', '--', ...paths);
    const head = (key: string) => out.match(new RegExp('^# branch\\.' + key + ' (.+)$', 'm'))?.[1] ?? null;
    const dirty = out.split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split(/[ \t]/).at(-1) ?? l);
    return { branch: head('head'), commit: head('oid')?.slice(0, 12) ?? null, dirty, error: null };
  } catch (error) {
    return { branch: null, commit: null, dirty: [], error: (error as Error).message.split('\n')[0] ?? 'git を読めません' };
  }
}

/** 保存の受け口が使う環境（CLI と同じ台帳・同じ事後検査）。 */
export function writeEnv() {
  const root = findRepoRoot();
  const s = writeState();
  const g = gitState(root, []);
  return {
    root, common: gitCommonDir(root), paths: ledgerPaths(root) as Record<string, string>, validate: () => validateLedger(root, 'pipe'),
    today: todayJst() as string, branch: g.branch ?? undefined, commitSha: g.commit ?? undefined, seen: s.seen,
  };
}

export function readSnapshot(): Snapshot {
  const readAt = new Date().toISOString();
  try {
    const root = findRepoRoot();
    const paths = ledgerPaths(root) as Record<string, string>;
    const texts = readLedger(paths) as Record<string, string>;
    const entries = (JSON.parse(texts.dispatch!) as { entries: LedgerEvent[] }).entries;
    const claims = (JSON.parse(texts.claims!) as { claims: { id: string; owner: string }[] }).claims;
    if (!Array.isArray(entries) || !Array.isArray(claims)) throw new Error('履歴または担当の記録の形が違います');
    let experiments: unknown = null;
    try {
      experiments = (readDataset(root, 'business.experiments') as { experiments: unknown[] }).experiments;
    } catch {
      experiments = null; // 今日の選定だけ止まる（backlogBoard が理由を返す）
    }
    const today = todayJst() as string;
    let claimed: { id: string }[] = [];
    try {
      claimed = otherOwners(root, gitCommonDir(root)) as { id: string }[];
    } catch {
      claimed = [];
    }
    const board = backlogBoard({ text: texts.text, entries, claims, experiments, today, claimed });
    return {
      ok: true, readAt, today, version: ledgerVersion(texts) as string, git: gitState(root, Object.values(paths)), board,
      cards: parseBacklog(texts.text) as OpenCard[], entries, claims,
    };
  } catch (error) {
    return { ok: false, error: (error as Error).message, readAt };
  }
}

/** この要求の相手に保存の操作を出してよいか（理由つき）。 */
export function writeAccess(headers: Headers): { ok: boolean; reason?: string } {
  return writeAvailable({ enabled: writeEnabled(), headers }) as { ok: boolean; reason?: string };
}
