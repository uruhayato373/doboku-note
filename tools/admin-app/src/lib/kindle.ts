import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { findRepoRoot, repoPath } from './repo-root';
import { loadProjectEntries } from './project';
import {
  loadKindleCatalog,
  inspectKindleInventory,
  buildPathDateMap,
  estimateFreshness,
  epubShaMapFromManifest,
  joinRoyalties,
  coverMediaUrl,
  artifactRelPaths,
  ROYALTIES_PATH,
  KINDLE_STATUS_LABELS,
  KINDLE_PLAN_LABELS,
  plansOf,
  nextPlanOf,
  specContents,
  royaltyHistoryOf,
  kindleSpecPath,
} from '../../../../scripts/lib/kindle-catalog.mjs';
import { todayJst } from '../../../../scripts/lib/jst-date.mjs';
import { datasetPath } from '../../../../scripts/lib/datasets.mjs';

/**
 * kindle.ts — `/product/status?ch=kindle`（read-only）の表示モデル。
 *
 * 判定ロジックは `scripts/lib/kindle-catalog.mjs` にすべて置き、ここでは表示用に
 * 整形するだけ。`config/kdp-memo.json`（accountEmail 等の秘密混じり）は
 * 読まない・表示しない。git log は read-only（`git log --name-only`）のみ実行する。
 */

// git log の対象パス。scripts/lib/kindle-catalog.mjs の estimateFreshness が参照する
// 入力（原稿ソース・spec・builder・共有レンダラ）と成果物（EPUB/表紙）の両方を含む。
const GIT_LOG_PATHS = [
  'scripts/kindle-dist',
  'content/site',
  'content/note',
  'content/kindle',
  'src/config/civil-1-exam-questions.json',
  'scripts/build/build-essay-kindle.mjs',
  'scripts/build/build-pe1-kindle.mjs',
  'scripts/build/build-takuitsu-reconstruct.mjs',
  'scripts/lib/kindle-md.mjs',
];

export interface KindleBookView {
  id: string;
  series: string;
  title: string;
  subtitle: string;
  priceJpy: number;
  status: string;
  version: string;
  submittedDate: string | null;
  publishedDate: string | null;
  asin: string | null;
  draftAsin: string | null;
  amazonUrl: string | null;
  epubExists: boolean;
  epubBytes: number;
  coverUrl: string | null;
  rebuildable: boolean;
  freshness: 'fresh' | 'stale' | 'unknown';
  /** 状態の日本語（制作中・出品できる・販売中・販売停止 など） */
  statusLabel: string;
  /** 正本の series（シリーズの名前）と巻の番号。一覧はこの順でまとめる */
  seriesName: string;
  seriesVolume: number | null;
  /** 日本の受取率（0.7 / 0.35）。無ければ null */
  royaltyRate: number | null;
  plans: KindlePlanView[];
  /** まだ来ていない最初の予定（無ければ過ぎた最後の予定）。overdue=予定日を過ぎた */
  nextPlan: (KindlePlanView & { overdue: boolean }) | null;
  supersedes: string[];
  supersededBy: string[];
  versionHistory: Array<{ version: string; date: string; change: string }>;
  priceHistory: Array<Record<string, unknown>>;
  /** spec.json の sources（収録記事）。spec の無い本（A 系）は null */
  contents: Array<{ path: string; heading: string; chars: number; missing: boolean }> | null;
  /** 月ごとの受取（royalties.json の全月）と累計 */
  royaltyMonths: Array<{ month: string; ebook: number; kenp: number; royalty: number; estimated: boolean }>;
  royaltyTotal: number;
}

export interface KindlePlanView {
  action: string;
  actionLabel: string;
  date: string;
  price: number | null;
  note: string | null;
}

export interface KindleRoyaltyView {
  ok: boolean;
  month?: string;
  fetchedAt?: string | null;
  estimated?: boolean;
  caveat?: string | null;
  total?: { bookCount?: number; ebook?: number; print?: number; kenp?: number; royalty?: number } | null;
  accountTotal?: { bookCount?: number; ebook?: number; print?: number; kenp?: number; royalty?: number } | null;
  accountKenpPagesRead?: number | null;
  perBook?: Array<{ bookId: string; title: string; royalty: number; inCatalog: boolean }>;
}

export interface KindleRelatedDoc {
  file: string;
  title: string;
  href: string;
}

export interface KindleView {
  books: KindleBookView[];
  summary: {
    total: number;
    byStatus: Record<string, number>;
    staleCount: number;
    unknownCount: number;
    notRebuildableCount: number;
    /** 予定を持つ冊数と、予定日を過ぎた冊数 */
    plannedCount: number;
    overdueCount: number;
  };
  /** 鮮度検査の状態。ok 以外は freshness が全冊 unknown ＝ stale=0 を健全と読まない。 */
  freshnessState: 'ok' | 'pending' | 'failed';
  royalties: KindleRoyaltyView | null;
  relatedDocs: KindleRelatedDoc[];
}

/** `/content` カード用の軽量サマリ（catalog だけ読む・git を呼ばない）。 */
export function loadKindleSummary(): { total: number; live: number; inReview: number } {
  const books = loadKindleCatalog();
  return {
    total: books.length,
    live: books.filter((b: { status: string }) => b.status === 'live').length,
    inReview: books.filter((b: { status: string }) => b.status === 'in_review').length,
  };
}

const execFileAsync = promisify(execFile);

// この git log は履歴が 1 万 commit 近くあるため会社 PC で 25〜35 秒かかる（2026-11-30 実測。
// パスを参照ファイル 1,143 件に絞っても 25 秒で縮まない）。リクエストの中で待つと毎回打ち切りに
// なり「検査不成立」が常態化したので、裏で走らせて HEAD ごとに結果を覚える。ページは数秒だけ待ち、
// 間に合わなければ直前の HEAD の結果（無ければ「計算中」）を返す。async 版を使うのは、
// execFileSync だと next dev の 1 プロセスを止めて無関係なリクエストまで詰まるため（2026-08-28）。
// 状態は globalThis に置く（dev のモジュール再評価で消えて二重に走らないように）。
const GIT_LOG_TIMEOUT_MS = 180_000;
const GIT_LOG_WAIT_MS = 3_000;
const GIT_LOG_RETRY_AFTER_FAIL_MS = 30_000;

type GitLogResult = { ok: boolean; text: string };
type GitLogRun = { head: string; startedAt: number; result: GitLogResult | null; promise: Promise<GitLogResult> };
const gitLogStore = globalThis as typeof globalThis & { __kindleGitLogRun?: GitLogRun; __kindleGitLogLastOk?: GitLogResult };

async function readHead(): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync('git', ['rev-parse', 'HEAD'], { cwd: findRepoRoot(), encoding: 'utf8', timeout: 10_000 });
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

function startGitLog(head: string): GitLogRun {
  const run: GitLogRun = { head, startedAt: Date.now(), result: null, promise: Promise.resolve({ ok: false, text: '' }) };
  run.promise = execFileAsync(
    'git',
    ['log', '--name-only', '--pretty=format:%cI', head, '--', ...GIT_LOG_PATHS],
    { cwd: findRepoRoot(), encoding: 'utf8', timeout: GIT_LOG_TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024 },
  ).then(
    ({ stdout }) => ({ ok: true, text: stdout }),
    () => ({ ok: false, text: '' }),
  ).then((result) => {
    run.result = result;
    if (result.ok) gitLogStore.__kindleGitLogLastOk = result;
    return result;
  });
  return run;
}

/** git log の結果。まだ 1 度も取れていなければ 'pending'。 */
async function runGitLog(): Promise<GitLogResult | 'pending'> {
  const head = await readHead();
  if (!head) return { ok: false, text: '' };
  let run = gitLogStore.__kindleGitLogRun;
  const retryFailed = run?.result && !run.result.ok && Date.now() - run.startedAt > GIT_LOG_RETRY_AFTER_FAIL_MS;
  if (!run || run.head !== head || retryFailed) {
    run = startGitLog(head);
    gitLogStore.__kindleGitLogRun = run;
  }
  if (run.result) return run.result;
  const settled = await Promise.race([
    run.promise,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), GIT_LOG_WAIT_MS)),
  ]);
  return settled ?? gitLogStore.__kindleGitLogLastOk ?? 'pending';
}

function readSpecFile(relPath: string): object | null {
  try {
    return JSON.parse(readFileSync(repoPath(relPath), 'utf8')) as object;
  } catch {
    return null;
  }
}

function readRepoText(relPath: string): string | null {
  try {
    return readFileSync(repoPath(...relPath.split('/')), 'utf8');
  } catch {
    return null;
  }
}

function planView(p: Record<string, unknown>): KindlePlanView {
  const action = String(p.action ?? '');
  return {
    action,
    actionLabel: (KINDLE_PLAN_LABELS as Record<string, string>)[action] ?? action,
    date: String(p.date ?? ''),
    price: typeof p.price === 'number' ? p.price : null,
    note: typeof p.note === 'string' ? p.note : null,
  };
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

function loadEpubShaMap(): Map<string, string> {
  try {
    const m = JSON.parse(readFileSync(repoPath(...datasetPath('state.r2-manifest').split('/')), 'utf8'));
    return epubShaMapFromManifest(m.entries);
  } catch {
    return new Map();
  }
}

function loadRoyaltiesJson(): unknown | null {
  if (!existsSync(ROYALTIES_PATH)) return null;
  try {
    return JSON.parse(readFileSync(ROYALTIES_PATH, 'utf8'));
  } catch {
    return null;
  }
}

export async function loadKindleView(): Promise<KindleView> {
  const books = loadKindleCatalog();
  const inventory = inspectKindleInventory(books);
  const invById = new Map(inventory.map((i: { id: string }) => [i.id, i]));

  const gitLog = await runGitLog();
  const pathDateMap = buildPathDateMap(gitLog === 'pending' ? '' : gitLog.text);
  const freshnessOk = gitLog !== 'pending' && gitLog.ok && pathDateMap.size > 0;
  const freshnessState = gitLog === 'pending' ? 'pending' : freshnessOk ? 'ok' : 'failed';
  const freshness = freshnessOk
    ? estimateFreshness(books, pathDateMap, readSpecFile, loadEpubShaMap())
    : { staleIds: [] as string[], unknownIds: books.map((b: { id: string }) => b.id), perBook: {} as Record<string, { freshness: string }> };

  const royaltiesJson = loadRoyaltiesJson();
  const todayKey = todayJst();

  const bookViews: KindleBookView[] = books.map((b: Record<string, unknown>) => {
    const inv = invById.get(b.id as string) as
      | { epub: { exists: boolean; bytes: number }; rebuildable: boolean }
      | undefined;
    const f = (freshness.perBook as Record<string, { freshness: 'fresh' | 'stale' | 'unknown' }>)[b.id as string];
    const asin = (b.asin as string | null) ?? null;
    return {
      id: b.id as string,
      series: (b.series as string) ?? '',
      title: (b.title as string) ?? '',
      subtitle: (b.subtitle as string) ?? '',
      priceJpy: (b.priceJpy as number) ?? 0,
      status: (b.status as string) ?? 'unknown',
      version: (b.version as string) ?? '',
      submittedDate: (b.submittedDate as string | null) ?? null,
      publishedDate: (b.publishedDate as string | null) ?? null,
      asin,
      draftAsin: (b.draftAsin as string | null) ?? null,
      amazonUrl: b.status === 'live' && asin ? `https://www.amazon.co.jp/dp/${asin}` : null,
      epubExists: inv?.epub.exists ?? false,
      epubBytes: inv?.epub.bytes ?? 0,
      coverUrl: coverMediaUrl(b),
      rebuildable: inv?.rebuildable ?? false,
      freshness: f?.freshness ?? 'unknown',
      ...ledgerFields(b, royaltiesJson, todayKey),
    };
  });
  // シリーズの名前 → 巻の番号の順にまとめる（同じシリーズの中で巻の番号が無い本は正本の order の順のまま後ろ）
  const seriesFirst = new Map<string, number>();
  bookViews.forEach((b, i) => { if (!seriesFirst.has(b.seriesName)) seriesFirst.set(b.seriesName, i); });
  const indexOf = new Map(bookViews.map((b, i) => [b.id, i]));
  bookViews.sort((a, b) =>
    (seriesFirst.get(a.seriesName)! - seriesFirst.get(b.seriesName)!)
    || ((a.seriesVolume ?? Number.MAX_SAFE_INTEGER) - (b.seriesVolume ?? Number.MAX_SAFE_INTEGER))
    || (indexOf.get(a.id)! - indexOf.get(b.id)!));

  const byStatus: Record<string, number> = {};
  for (const b of bookViews) byStatus[b.status] = (byStatus[b.status] ?? 0) + 1;

  const royalties = joinRoyalties(books, royaltiesJson) as KindleRoyaltyView;

  const relatedDocs: KindleRelatedDoc[] = loadProjectEntries()
    .filter((e) => e.channel.includes('kindle'))
    .map((e) => ({ file: e.file, title: e.title, href: `/docs/${e.slug}` }));

  return {
    books: bookViews,
    summary: {
      total: bookViews.length,
      byStatus,
      staleCount: freshness.staleIds.length,
      unknownCount: freshness.unknownIds.length,
      notRebuildableCount: bookViews.filter((b) => !b.rebuildable).length,
      plannedCount: bookViews.filter((b) => b.plans.length > 0).length,
      overdueCount: bookViews.filter((b) => b.nextPlan?.overdue).length,
    },
    freshnessState,
    royalties,
    relatedDocs,
  };
}

/** 台帳の欄（状態の日本語・シリーズ・予定・置き換え・履歴・収録記事・受取の推移）を表示用に整える */
function ledgerFields(b: Record<string, unknown>, royaltiesJson: unknown, todayKey: string) {
  const plans = (plansOf(b) as Record<string, unknown>[]).map(planView);
  const next = nextPlanOf(b, todayKey) as Record<string, unknown> | null;
  const spec = readSpecFile(kindleSpecPath(b.id as string));
  const history = royaltyHistoryOf(b.id as string, royaltiesJson) as { months: KindleBookView['royaltyMonths']; total: number };
  const status = (b.status as string) ?? 'unknown';
  return {
    statusLabel: (KINDLE_STATUS_LABELS as Record<string, string>)[status] ?? status,
    seriesName: (b.series as string) ?? '',
    seriesVolume: typeof b.seriesVolume === 'number' ? b.seriesVolume : null,
    royaltyRate: typeof b.royalty === 'number' ? b.royalty : null,
    plans,
    nextPlan: next ? { ...planView(next), overdue: String(next.date) < todayKey } : null,
    supersedes: strings(b.supersedes),
    supersededBy: strings(b.supersededBy),
    versionHistory: Array.isArray(b.versionHistory) ? (b.versionHistory as KindleBookView['versionHistory']) : [],
    priceHistory: Array.isArray(b.priceHistory) ? (b.priceHistory as KindleBookView['priceHistory']) : [],
    contents: spec ? (specContents(spec, readRepoText) as KindleBookView['contents']) : null,
    royaltyMonths: history.months,
    royaltyTotal: history.total,
  };
}

export interface KindlePreviewView {
  id: string;
  title: string;
  status: string;
  coverUrl: string | null;
  /** プレビュー未生成なら null */
  pages: { url: string; item: string }[] | null;
  generatedAt: string | null;
  /** プレビューが今の EPUB から作られたか（EPUB が無ければ null） */
  matchesEpub: boolean | null;
}

/** /content/kindle/<id> — EPUB のページ画像（.tmp/kindle-preview/<id>/manifest.json）を表示用に読む。 */
export function loadKindlePreview(id: string): KindlePreviewView | null {
  const book = loadKindleCatalog().find((b: { id: string }) => b.id === id) as Record<string, unknown> | undefined;
  if (!book) return null;
  const manifestPath = repoPath('.tmp', 'kindle-preview', id, 'manifest.json');
  const manifest = existsSync(manifestPath)
    ? (JSON.parse(readFileSync(manifestPath, 'utf8')) as { epubSha256: string; generatedAt: string; pages: { file: string; item: string }[] })
    : null;
  const epubRel = artifactRelPaths(book).epub as string | null;
  const epubPath = epubRel ? repoPath(...epubRel.split('/')) : null;
  const epubSha = epubPath && existsSync(epubPath) ? createHash('sha256').update(readFileSync(epubPath)).digest('hex') : null;
  return {
    id,
    title: (book.title as string) ?? id,
    status: (book.status as string) ?? 'unknown',
    coverUrl: coverMediaUrl(book),
    pages: manifest ? manifest.pages.map((p) => ({ url: `/media/kindlepreview/${encodeURIComponent(id)}/${p.file}`, item: p.item })) : null,
    generatedAt: manifest?.generatedAt ?? null,
    matchesEpub: manifest && epubSha ? manifest.epubSha256 === epubSha : null,
  };
}
