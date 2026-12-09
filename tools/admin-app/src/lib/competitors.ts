import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readDataset, readLatest } from '../../../../scripts/lib/dataset-io.mjs';
import { competitorEntityId, groupCompetitorEntities } from '../../../../scripts/lib/competitor-entities.mjs';
import { loadCompetitorPositionsAudit, positionLabel, rivalFacts } from '../../../../scripts/lib/competitor-positions.mjs';
import { datasetFiles, datasetPath } from '../../../../scripts/lib/datasets.mjs';
import { listedCoconalaServices } from '../../../../src/lib/coconala-services';
import { findRepoRoot } from './repo-root';
import { yen } from './format';

/**
 * competitors.ts — `/strategy/competitors`（競合・人が見る画面）の表示モデル。
 *
 * 正本は scout-coconala-competitors.mjs が書く時系列（台帳 coconala.competitors＝`data/coconala/competitors/<日付>.json`）。
 * 最新の 1 本を今の値、同じセラーが載っている過去の 1 本を比較の基準にする（新規追跡は基準なし）。
 * 値を足さない・推測しない。取得できていない値は null のまま渡す。
 */

type RawCompetitor = {
  handle: string;
  label: string;
  exams: string[];
  counts?: { services?: number };
  price?: { min?: number; median?: number; max?: number } | null;
  platformExtra?: { totalSales?: number; totalReviews?: number; avgRating?: number };
  services?: { priceYen?: number; reviews?: number }[];
};
type RawSnapshot = {
  fetchedAt: string;
  competitors: RawCompetitor[];
  drift?: { handle: string; type: string; detail: string }[];
};

export type CompetitorRow = {
  handle: string;
  label: string;
  exams: string[];
  services: number | null;
  priceMin: number | null;
  priceMedian: number | null;
  priceMax: number | null;
  sales: number | null;
  rating: number | null;
  /**
   * 売上（円）。自社は受注記録の実数、競合は推定＝取得できた関連サービスだけの Σ(価格 × サービスの販売実績)。
   * サービス行の reviews はカードの「実績 N 件」＝販売数。他分野の出品・オプション・過去の価格・割引は入らない。
   */
  revenueYen: number | null;
  /** 基準からの売上の増分（円）。競合は基準のスナップショットで同じ推定をした値との差。 */
  revenueDeltaYen: number | null;
  /** true＝推定値（競合）、false＝実数（自社）。 */
  revenueEstimated: boolean;
  /**
   * 取得できたサービスの販売実績の合計が累計販売の半分未満＝売上推定はそのセラーの一部だけ（他分野の出品や
   * 検索に出ない出品が多い）。例: 施工管理の一次模試を多数売るセラーで二次模試だけ取れている。
   */
  partial: boolean;
  /** 基準スナップショットからの累計販売の増分（基準なし＝null）。 */
  salesDelta: number | null;
  /** 基準スナップショットの日付（YYYY-MM-DD）。 */
  baseDate: string | null;
  /** 価格・品揃えの変化（sales 以外の drift）。基準との差から組み立てる。 */
  changes: string[];
};

export type CompetitorView = {
  platform: 'coconala';
  fetchedDate: string | null;
  rows: CompetitorRow[];
  /** 自社の行。出品は coconala-services.ts の listed、販売は data/coconala/orders.json（自社の受注記録）から数える。 */
  self: CompetitorRow;
  examLabels: Record<string, string>;
};

const DATE_RE = /(\d{4}-\d{2}-\d{2})\.json$/;
/** 比較の基準は最新から 30 日以上前の直近スナップショット（無ければ直前の 1 本）。数日前の再取得と比べても変化が見えないため。 */
const BASE_MIN_DAYS = 30;
const daysBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000;

function readJson<T>(path: string): T | null {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T;
  } catch {
    return null;
  }
}

function changesBetween(base: RawCompetitor, now: RawCompetitor): string[] {
  const out: string[] = [];
  const bs = base.counts?.services;
  const ns = now.counts?.services;
  if (typeof bs === 'number' && typeof ns === 'number' && bs !== ns) out.push(`出品 ${bs}→${ns}`);
  for (const [key, name] of [['min', '最低'], ['median', '中央'], ['max', '最高']] as const) {
    const b = base.price?.[key];
    const n = now.price?.[key];
    if (typeof b === 'number' && typeof n === 'number' && b !== n) out.push(`${name} ${yen(b)}→${yen(n)}`);
  }
  return out;
}

export function loadCompetitorView(): CompetitorView {
  const root = findRepoRoot();
  const files = (datasetFiles(root, 'coconala.competitors') as string[])
    .map((f) => ({ f, m: DATE_RE.exec(f) }))
    .filter((x): x is { f: string; m: RegExpExecArray } => x.m !== null)
    .map(({ f, m }) => ({ date: m[1]!, path: join(root, f) }))
    .sort((a, b) => b.date.localeCompare(a.date));
  const snaps = files
    .map((x) => ({ date: x.date, snap: readJson<RawSnapshot>(x.path) }))
    .filter((x): x is { date: string; snap: RawSnapshot } => x.snap !== null);

  const registry = readJson<{ qualifications: { id: string; label: string }[] }>(
    join(root, datasetPath('config.qualification-registry')),
  );
  const examLabels = Object.fromEntries((registry?.qualifications ?? []).map((q) => [q.id, q.label]));

  const latest = snaps[0];
  const selfBase = latest ? snaps.find((s) => daysBetween(s.date, latest.date) >= BASE_MIN_DAYS)?.date ?? null : null;
  const self = loadSelfRow(root, selfBase);
  if (!latest) return { platform: 'coconala', fetchedDate: null, rows: [], self, examLabels };

  const rows: CompetitorRow[] = latest.snap.competitors.map((c) => {
    const has = (s: (typeof snaps)[number]) => s.snap.competitors.some((x) => x.handle === c.handle);
    const older = snaps.slice(1).filter(has);
    const base = older.find((s) => daysBetween(s.date, latest.date) >= BASE_MIN_DAYS) ?? older[0];
    const prev = base?.snap.competitors.find((x) => x.handle === c.handle);
    const sales = c.platformExtra?.totalSales ?? null;
    const prevSales = prev?.platformExtra?.totalSales;
    const salesDelta = sales !== null && typeof prevSales === 'number' ? sales - prevSales : null;
    const revenue = estimateRevenue(c);
    const prevRevenue = prev ? estimateRevenue(prev) : null;
    return {
      handle: c.handle,
      label: c.label,
      exams: c.exams,
      services: c.counts?.services ?? null,
      priceMin: c.price?.min ?? null,
      priceMedian: c.price?.median ?? null,
      priceMax: c.price?.max ?? null,
      sales,
      rating: c.platformExtra?.avgRating ?? null,
      salesDelta,
      revenueYen: revenue,
      revenueDeltaYen: revenue !== null && prevRevenue !== null ? revenue - prevRevenue : null,
      revenueEstimated: true,
      partial: isPartial(c),
      baseDate: base?.date ?? null,
      changes: prev ? changesBetween(prev, c) : [],
    };
  });
  return { platform: 'coconala', fetchedDate: latest.date, rows, self, examLabels };
}

/** coconala-services.ts の examScope を資格 id（qualification-registry.json）へ寄せる。 */
const SCOPE_TO_EXAM: Record<string, string> = { 'civil-1': 'civil-construction-1', 'civil-2': 'civil-construction-2' };

function loadSelfRow(root: string, baseDate: string | null): CompetitorRow {
  const listed = listedCoconalaServices();
  const prices = listed.map((s) => s.priceYen).sort((a, b) => a - b);
  const log = readJson<{ orders?: { date: string; priceYen?: number }[] } | { date: string; priceYen?: number }[]>(join(root, datasetPath('coconala.orders')));
  const orders = Array.isArray(log) ? log : (log?.orders ?? []);
  const recent = baseDate ? orders.filter((o) => o.date >= baseDate) : [];
  const sum = (xs: { priceYen?: number }[]) => xs.reduce((n, o) => n + (o.priceYen ?? 0), 0);
  return {
    handle: 'self',
    label: '自社',
    exams: [...new Set(listed.flatMap((s) => s.examScope.map((e) => SCOPE_TO_EXAM[e] ?? e)))],
    services: listed.length,
    priceMin: prices[0] ?? null,
    priceMedian: prices.length ? prices[Math.floor((prices.length - 1) / 2)]! : null,
    priceMax: prices.at(-1) ?? null,
    sales: orders.length,
    rating: null,
    salesDelta: baseDate ? recent.length : null,
    revenueYen: sum(orders),
    revenueDeltaYen: baseDate ? sum(recent) : null,
    revenueEstimated: false,
    partial: false,
    baseDate,
    changes: [],
  };
}

/** 取得できたサービスの販売実績の合計が累計販売の半分未満か。材料が無ければ false（判定しない）。 */
function isPartial(c: RawCompetitor): boolean {
  const total = c.platformExtra?.totalSales;
  const captured = (c.services ?? []).reduce((n, s) => n + (s.reviews ?? 0), 0);
  return !!total && captured > 0 && captured * 2 < total;
}

/** 関連サービスの売上推定。Σ(価格 × 販売実績)。サービス行の reviews はカードの「実績 N 件」（販売数）。材料が無ければ null。 */
function estimateRevenue(c: RawCompetitor): number | null {
  const priced = (c.services ?? []).filter((s) => typeof s.priceYen === 'number' && typeof s.reviews === 'number');
  if (priced.length === 0) return null;
  return priced.reduce((n, s) => n + s.priceYen! * s.reviews!, 0);
}

/** 講座の企業の観測（台帳 courses.competitors の最新）。公式ページの目視で人が入れる。自動取得はしていない。 */
export type CourseOffer = { name: string; priceYen: number; orMore: boolean };
export type CourseRow = {
  handle: string;
  label: string;
  exams: string[];
  sourceKind: 'official' | 'third-party';
  sourceUrl: string;
  offers: CourseOffer[];
  scope: string;
  onPass: string | null;
  onFail: string | null;
};
export type CourseView = { observedDate: string | null; reading: string | null; rows: CourseRow[] };

export function loadCourseView(): CourseView {
  const latest = readLatest(findRepoRoot(), 'courses.competitors')?.data as { observedDate: string; reading: string; competitors: CourseRow[] } | undefined;
  return { observedDate: latest?.observedDate ?? null, reading: latest?.reading ?? null, rows: latest?.competitors ?? [] };
}

// ---- 1 社ページ（?entity=）。同じ相手のチャネルをまたぐアカウントを束ね、観測・立ち位置・文書を並べる ----

export type EntityAccount = {
  channel: string;
  channelLabel: string;
  handle: string;
  label: string;
  url: string | null;
  /** 最新の取得物の日付。未取得は null */
  date: string | null;
  state: 'measured' | 'missing' | 'failed';
  /** 最新の取得物からの数字（講座は offers で別に出す） */
  facts: string;
  /** 前回の取得からの変化（取得物の drift） */
  changes: string[];
  /** 講座の企業の観測（courses のときだけ） */
  course: CourseRow | null;
};
export type EntityPosition = { id: string; label: string; channelLabel: string; holds: string };
export type EntityView = {
  id: string;
  label: string;
  exams: string[];
  accounts: EntityAccount[];
  positions: EntityPosition[];
  docs: string[];
};

/** 競合の調査の文書の置き場（docs/reviews/competitors/README.md の決まり） */
const COMPETITOR_DOC_DIRS = ['docs/reviews/competitors', 'docs/marketing', 'docs/strategy'];

const ENTITY_CHANNEL_LABEL: Record<string, string> = { note: 'note', youtube: 'YouTube', x: 'X', instagram: 'Instagram', coconala: 'ココナラ', courses: '講座' };

function accountUrl(channel: string, handle: string, course: CourseRow | null): string | null {
  switch (channel) {
    case 'note': return `https://note.com/${handle}`;
    case 'youtube': return `https://www.youtube.com/channel/${handle}`;
    case 'x': return `https://x.com/${handle}`;
    case 'instagram': return `https://www.instagram.com/${handle}/`;
    case 'coconala': return `https://coconala.com/users/${handle}`;
    case 'courses': return course?.sourceUrl ?? null;
    default: return null;
  }
}

/** 相手の id（competitors.json の entity、無ければ `<チャネル>:<handle>`）から 1 社ページの表示モデルを作る。無ければ null */
export function loadCompetitorEntity(id: string): EntityView | null {
  const { ledger, tracked, snapshots, registry } = loadCompetitorPositionsAudit(findRepoRoot());
  const entity = (groupCompetitorEntities(tracked) as { id: string; label: string; exams: string[]; accounts: { channel: string; handle: string; label: string }[] }[]).find((e) => e.id === id);
  if (!entity) return null;
  const qualifications = (registry as { qualifications: { id: string; label: string }[] }).qualifications;
  const courses = loadCourseView();
  const mine = new Set(entity.accounts.map((a) => `${a.channel}:${a.handle}`));

  const accounts: EntityAccount[] = entity.accounts.map((a) => {
    const course = a.channel === 'courses' ? (courses.rows.find((r) => r.handle === a.handle) ?? null) : null;
    const snap = (snapshots as Record<string, { date: string; data: { drift?: { handle: string; detail?: string; type: string }[] } }>)[a.channel];
    const f = rivalFacts(a, snapshots) as { date: string | null; state: EntityAccount['state']; text: string };
    const measured = a.channel === 'courses' ? (course ? 'measured' : 'missing') : f.state;
    return {
      channel: a.channel,
      channelLabel: ENTITY_CHANNEL_LABEL[a.channel] ?? a.channel,
      handle: a.handle,
      label: a.label,
      url: accountUrl(a.channel, a.handle, course),
      date: a.channel === 'courses' ? (course ? courses.observedDate : null) : f.date,
      state: measured,
      facts: a.channel === 'courses' ? (course ? '' : '未取得') : f.text.replace(/^全体: /, ''),
      changes: (snap?.data.drift ?? []).filter((d) => d.handle === a.handle).map((d) => d.detail ?? d.type),
      course,
    };
  });

  type Ledger = { positions: { id: string; exams: string[]; topic?: string; read: string[]; rivals: { channel: string; handle: string; holds: string }[]; stances: { evidence?: string[] }[] }[] };
  const positions: EntityPosition[] = [];
  const docs = new Set<string>();
  for (const p of (ledger as Ledger).positions) {
    const hits = p.rivals.filter((r) => mine.has(`${r.channel}:${r.handle}`));
    if (!hits.length) continue;
    for (const r of hits) positions.push({ id: p.id, label: positionLabel(p, registry) as string, channelLabel: ENTITY_CHANNEL_LABEL[r.channel] ?? r.channel, holds: r.holds });
    for (const d of [...p.read, ...p.stances.flatMap((s) => s.evidence ?? [])]) docs.add(d.replace(/:\d+$/, ''));
  }
  // 立ち位置に入っていない相手も、調査の文書が handle を書いていれば結ぶ
  const root = findRepoRoot();
  for (const dir of COMPETITOR_DOC_DIRS) {
    for (const name of readdirSync(join(root, dir)).filter((n) => n.endsWith('.md'))) {
      const text = readFileSync(join(root, dir, name), 'utf8');
      if (entity.accounts.some((a) => text.includes(a.handle))) docs.add(`${dir}/${name}`);
    }
  }

  return {
    id: entity.id,
    label: entity.label,
    exams: entity.exams.map((e) => qualifications.find((q) => q.id === e)?.label ?? e),
    accounts,
    positions,
    docs: [...docs].filter((d) => d.startsWith('docs/')).sort(),
  };
}

/** (チャネル, handle) から 1 社ページの id を引く。追跡リストに無ければ `<チャネル>:<handle>` */
export function entityIdResolver(): (channel: string, handle: string) => string {
  const tracked = readDataset(findRepoRoot(), 'config.competitors') as Record<string, { competitors?: { handle: string; entity?: string }[] }>;
  return (channel, handle) => {
    const row = tracked[channel]?.competitors?.find((c) => c.handle === handle);
    return competitorEntityId(channel, row ?? { handle });
  };
}
