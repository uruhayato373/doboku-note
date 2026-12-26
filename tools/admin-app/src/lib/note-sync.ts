import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { datasetPath } from '../../../../scripts/lib/datasets.mjs';
import { findRepoRoot } from './repo-root';
import { readNoteIndex } from './ledger';

/**
 * note の記事単位の反映計画（scripts/note/note-sync-plan.mjs --json）と、Mac の週次の実行記録（sync-log.json）。
 * 判定は CLI 側（scripts/lib/note-sync-plan.mjs）に置き、ここは読むだけ。取得に失敗したら ok:false を返し、
 * 「反映待ち 0」に化けさせない（CLAUDE.md §9）。
 */
export type SyncPart = 'body' | 'cover' | 'tags' | 'title';
export interface SyncItem {
  path: string;
  noteId: string;
  title: string;
  exam: string;
  pricing: string;
  images: number;
  parts: SyncPart[];
  reasons: Partial<Record<SyncPart, string>>;
  rank?: number;
  priority?: { directYen: number | null; magazineShareYen: number | null; pageViews: number | null; score: number };
  status: 'ready' | 'blocked';
  blocker: string | null;
  needsPdfPull: boolean;
  abort: { reason: string; at: string } | null;
}
export interface SyncPlan {
  ok: boolean;
  error: string | null;
  counts: { synced: number; ready: number; blocked: number; pdfPull: number; parts: Record<SyncPart, number>; blockers: Record<string, number> };
  blockers: Record<string, { label: string; action: string }>;
  items: SyncItem[];
  /** 索引で反映済みと分かる記事の path（noteSyncPlanFromIndex だけが持つ） */
  syncedPaths?: string[];
}
export interface SyncRun {
  startedAt: string;
  finishedAt: string;
  articles: { attempted: number; updated: { path: string; parts: SyncPart[] }[]; failed: { path: string; reason: string }[] };
  magazines: { attempted: number; updated: { key: string }[]; failed: { key: string; reason: string }[] };
  problems: string[];
  plan?: { synced: number; ready: number; blocked: number };
}

export function noteSyncPlan(): SyncPlan {
  const empty = { counts: { synced: 0, ready: 0, blocked: 0, pdfPull: 0, parts: { body: 0, cover: 0, tags: 0, title: 0 }, blockers: {} }, blockers: {}, items: [] };
  const root = findRepoRoot();
  try {
    const out = execFileSync(process.execPath, ['scripts/note/note-sync-plan.mjs', '--json'], { cwd: root, encoding: 'utf8', timeout: 120_000, maxBuffer: 64 * 1024 * 1024 });
    return { ok: true, error: null, ...(JSON.parse(out) as Omit<SyncPlan, 'ok' | 'error'>) };
  } catch (e) {
    return { ok: false, error: (e as Error).message.slice(0, 200), ...empty };
  }
}

/**
 * 索引（.claude/state/content-ledger.json）に保存済みの同期の状態から計画を組む。子プロセスを起動しない（DN-1373）。
 * 索引は build-content-ledger が note-sync-plan と同じ判定で作る。台帳の画面が古ければ作り直す。
 * 読めない・同期の欄が無いときは ok:false（反映待ち 0 に化けさせない）。精密な計画は noteSyncPlan（/content/note-sync）。
 */
export function noteSyncPlanFromIndex(): SyncPlan {
  const empty = { counts: { synced: 0, ready: 0, blocked: 0, pdfPull: 0, parts: { body: 0, cover: 0, tags: 0, title: 0 }, blockers: {} }, blockers: {}, items: [] };
  try {
    const { index, error } = readNoteIndex();
    if (!index) throw new Error(error ?? '索引を読めない');
    if (!index.counts?.sync || !Array.isArray(index.notes)) throw new Error('索引に同期の欄が無い');
    const items: SyncItem[] = [];
    const syncedPaths: string[] = [];
    for (const n of index.notes) {
      if (!n.sync) continue;
      if (n.sync.status === 'synced') { syncedPaths.push(n.path); continue; }
      items.push({
        path: n.path, noteId: '', title: n.title ?? '', exam: '', pricing: '', images: 0,
        parts: n.sync.parts as SyncPart[], reasons: (n.sync.reasons ?? {}) as SyncItem['reasons'], status: n.sync.status, blocker: n.sync.blocker,
        needsPdfPull: false, abort: null,
      });
    }
    return { ok: true, error: null, counts: index.counts.sync as unknown as SyncPlan['counts'], blockers: index.blockers ?? {}, items, syncedPaths };
  } catch (e) {
    return { ok: false, error: (e as Error).message.slice(0, 200), ...empty };
  }
}

export function noteSyncRuns(): SyncRun[] {
  const p = `${findRepoRoot()}/${datasetPath('note.sync-log')}`;
  if (!existsSync(p)) return [];
  try {
    return (JSON.parse(readFileSync(p, 'utf8')) as { runs?: SyncRun[] }).runs ?? [];
  } catch {
    return [];
  }
}

/** 人の判断が要る止まり（approval・boundary・trial-guard・meta は blocker、img-lost は中断の理由）。aborted の自動再試行待ちは含めない */
const APPROVAL_BLOCKERS = new Set(['approval', 'boundary', 'trial-guard', 'meta']);
export const needsApproval = (i: Pick<SyncItem, 'status' | 'blocker' | 'abort'>): boolean =>
  i.status === 'blocked' && (APPROVAL_BLOCKERS.has(i.blocker ?? '') || i.abort?.reason === 'img-lost');

/** 計画の状態を数える。添付は「live の添付の確認結果」が保存されていないので、PDF 取り寄せが要る件数だけを出す */
export function summarizePlan(items: Pick<SyncItem, 'status' | 'blocker' | 'abort' | 'needsPdfPull'>[]) {
  return {
    ready: items.filter((i) => i.status === 'ready').length,
    blocked: items.filter((i) => i.status === 'blocked').length,
    approval: items.filter(needsApproval).length,
    pdfPull: items.filter((i) => i.needsPdfPull).length,
  };
}

/** 最終実行の件数。記録（sync-log）に書かれた配列から数える。記録が無い（runs が空）ときは null */
export function summarizeRun(run: SyncRun | null | undefined) {
  if (!run?.articles) return null;
  const a = run.articles as SyncRun['articles'] & { selected?: number; deferred?: unknown[] };
  const updated = a.updated.length, failed = a.failed.length, deferred = Array.isArray(a.deferred) ? a.deferred.length : null;
  // 選んだ件数が記録されていれば、成功・失敗・保留のどれにも入らない分が「未着手」
  const unprocessed = typeof a.selected === 'number' ? Math.max(0, a.selected - updated - failed - (deferred ?? 0)) : null;
  return { startedAt: run.startedAt, finishedAt: run.finishedAt, selected: a.selected ?? null, updated, failed, deferred, unprocessed };
}
