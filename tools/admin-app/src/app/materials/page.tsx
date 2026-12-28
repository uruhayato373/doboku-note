import Link from 'next/link';
import { DataTable, DetailList, DetailSheet, DetailText, ScreenTabs, StatRow, StatusBadge, type DataTableRow, type UpTo5, type DataTableColumn } from '@/components/admin';
import { ListPage, ListView, Notice, type ListColumns, type ListRow } from '@/components/list-page';
import { Section, Stack } from '@/components/layout';
import { PageHead } from '@/components/ui';
import { ATTENTION } from '@/lib/list-view';
import { findRepoRoot } from '@/lib/repo-root';
import { expansionReport, sourceSummary, linkedProductsByUnit, siteWiring, DECISION_LABELS } from '../../../../../scripts/lib/content-expansion.mjs';
import categories from '../../../../../src/config/categories.json';
import { SITE_ORIGIN } from '../../../../../scripts/lib/site-identity.mjs';
import { loadReferenceSources } from '../../../../../scripts/lib/reference-sources.mjs';
import { bookCoverageSummary, summarizeExclusions, manifestRepoPath, ocrPendingIssue } from '../../../../../scripts/lib/reference-book-bundle.mjs';
import { parseBacklog } from '../../../../../scripts/lib/backlog-lib.mjs';
import { TODO_ROOT } from '../../../../../scripts/lib/repository-paths.mjs';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { num } from '@/lib/format';

type BookCoverage = { pdfPages: number; excludedPdfPages: number; plannedPages: number; imagedPages: number | null; ocr: { complete: number; notNeeded: number; unfinished: number } | null; manifestMatchesPlan: boolean | null; exclusions: { reason: string; pages: number; files: number[] }[]; ocrTracking: string | null; ocrUntracked: boolean };

/** 書籍の網羅（原本の頁・理由つきの除外・ページ画像・文字起こしと残りを追うカード）。正本は config/reference-sources.json と book-manifest.json。 */
function loadBookCoverage(root: string, sourceId: string): BookCoverage | null {
  try {
    const src = (loadReferenceSources() as { sources: { id: string; bookBundle?: unknown }[] }).sources.find((x) => x.id === sourceId && x.bookBundle);
    if (!src) return null;
    const file = join(root, manifestRepoPath(src as never));
    const manifest = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
    const c = bookCoverageSummary(src as never, manifest) as Omit<BookCoverage, 'exclusions' | 'ocrTracking' | 'ocrUntracked'> & { excluded: { order: number; start: number; end: number; reason: string }[] };
    const backlogFile = join(TODO_ROOT, 'backlog.md');
    const openIds = new Set((existsSync(backlogFile) ? parseBacklog(readFileSync(backlogFile, 'utf8')) : []).map((x: { id: string | null }) => x.id).filter(Boolean) as string[]);
    const track = ocrPendingIssue(src as never, manifest, openIds) as { tracking: string | null; error: string | null };
    return { ...c, exclusions: summarizeExclusions(c.excluded) as BookCoverage['exclusions'], ocrTracking: track.tracking, ocrUntracked: Boolean(track.error) };
  } catch {
    return null;
  }
}

export const dynamic = 'force-dynamic';

type Unit = {
  id: string;
  need: string;
  content: string;
  artifacts: { path: string; state: string }[];
  productArtifacts: { path: string }[];
  backlogIds?: string[];
  reason: string;
  evidenceLevel: string;
  locators: string[];
  visual: { decision: string; reason?: string };
  derivative: { decision: string; reason?: string };
  pending: boolean;
  sourceWaiting: boolean;
  stale: boolean;
};
type Source = { sourceId: string; title: string; scopeNote?: string; units: Unit[] };
type Summary = ReturnType<typeof sourceSummary>;
type SitePage = { slug: string; title: string; category: string; group: string | null; published: boolean; url: string | null; units: number; impressions: number; clicks: number };
type Wiring = { bySource: Map<string, SitePage[]>; byPage: Map<string, { sourceId: string; units: number }[]>; gsc: { file: string | null; period: string | null } };

const categoryLabel = (slug: string) => (categories as { slug: string; label: string }[]).find((c) => c.slug === slug)?.label ?? slug;
const groupLabels: Record<string, string> = { keyword: 'キーワード', guide: 'ガイド', textbook: 'テキスト', 'past-exam': '過去問', primary: '一次過去問', secondary: '二次過去問', pillar: 'ピラー' };

const label = (key: string) => (DECISION_LABELS as Record<string, string>)[key] ?? key;
const evidenceLabels: Record<string, string> = { 'body-reviewed': '本文照合', 'prior-review': '過去の照合記録', 'topic-map': '概念名の対応のみ', 'source-unavailable': '原典不足' };
const needsAttention = (u: Unit) => u.pending || u.sourceWaiting || u.stale;
const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : '—');
const ratio = (n: number, d: number) => (d ? (n / d) * 100 : null);
const Dash = () => <span className="text-muted-foreground">—</span>;

const SOURCE_COLUMNS: ListColumns = [
  { key: 'title', label: '教材', wrap: true },
  { key: 'units', label: '論点', num: true },
  { key: 'content', label: '本文', num: true },
  { key: 'products', label: '商品', num: true },
  { key: 'attention', label: '要確認', num: true },
];
const UNIT_COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'need', label: '論点', wrap: true },
  { key: 'content', label: '本文' },
  { key: 'visual', label: '図解' },
  { key: 'derivative', label: 'SNS' },
  { key: 'backlog', label: '展開予定' },
];
const PAGE_COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'title', label: 'ページ', wrap: true },
  { key: 'state', label: '状態' },
  { key: 'units', label: '論点', num: true },
  { key: 'impressions', label: '表示', num: true },
  { key: 'clicks', label: 'クリック', num: true },
];

/**
 * /materials — 教材（人が見る画面）。一覧は教材ごとの本文・商品の割合と要確認の数（最初は要確認のある教材だけ）、
 * `?id=<教材id>` はその教材の論点ごとの展開先と、展開予定（バックログのカード）を出す。論点の行を開くと
 * 判定の理由・根拠の箇所・成果物が確認後に変わったかを出す。`&only=attention` は要確認（未確認・原典待ち・
 * 変更後の再確認）の論点だけに絞る。
 * 商品の列は、台帳に記録した商品原稿と、論点の記事へリンクしている note / Kindle（linkedProductsByUnit・派生）を合わせたもの。
 *
 * 台帳の正本は .claude/state/content-expansion.json、判定と集計は scripts/lib/content-expansion.mjs
 * （expansionReport・sourceSummary）が唯一の実装。旧 /content/expansion（確認待ち）はここへ統合した。
 * `&view=site` は教材の「サイトの配線先」＝論点の記事を資格 ＞ 区分ごとに、公開 URL・公開状態・GSC の表示/クリック・
 * 根拠の論点数・同じページを使う他の教材（逆引き）と並べる（siteWiring・派生情報で台帳には書かない）。
 * 教材の本文は出さない（論点と展開状況だけ）。
 */
export default async function MaterialsPage({ searchParams }: { searchParams: Promise<{ id?: string; only?: string; view?: string; list?: string }> }) {
  const { id, only, view, list } = await searchParams;
  let report: { sources: Source[]; issues: string[] };
  let linked: Map<string, string[]>;
  let wiring: Wiring;
  try {
    report = expansionReport(findRepoRoot()) as unknown as { sources: Source[]; issues: string[] };
    linked = (await linkedProductsByUnit(findRepoRoot(), report as never)) as Map<string, string[]>;
    wiring = (await siteWiring(findRepoRoot(), report as never)) as unknown as Wiring;
  } catch {
    return (
      <>
        <PageHead title="教材" />
        <p className="text-sm text-muted-foreground">教材の一覧を読み取れません。</p>
      </>
    );
  }
  const source = id ? report.sources.find((s) => s.sourceId === id) : undefined;
  // 商品＝台帳に記録した商品原稿、または論点の記事へリンクしている note / Kindle（関連商品・派生情報）
  const products = (u: Unit) => [...new Set([...u.productArtifacts.map((a) => a.path), ...(linked.get(u.id) ?? [])])];
  if (source && view === 'site') return <SiteView source={source} wiring={wiring} sources={report.sources} />;
  return source ? <Detail source={source} products={products} only={only} sitePages={wiring.bySource.get(source.sourceId)?.length ?? 0} book={loadBookCoverage(findRepoRoot(), source.sourceId)} /> : <List sources={report.sources} issues={report.issues} products={products} view={list} />;
}

function List({ sources, issues, products, view }: { sources: Source[]; issues: string[]; products: (u: Unit) => string[]; view?: string }) {
  const rows: ListRow[] = sources.map((s) => {
    const m = sourceSummary(s) as Summary;
    const attention = m.pending + m.blocked + m.stale;
    const productUnits = s.units.filter((u) => products(u).length > 0).length;
    return {
      id: s.sourceId,
      views: attention ? [ATTENTION] : [],
      values: {
        title: s.title,
        units: m.units,
        content: ratio(m.content, m.contentTarget),
        products: productUnits ? ratio(productUnits, m.units) : null,
        attention,
      },
      cells: {
        title: <Link href={`/materials?id=${encodeURIComponent(s.sourceId)}`}>{s.title}</Link>,
        content: pct(m.content, m.contentTarget),
        products: productUnits ? pct(productUnits, m.units) : <Dash />,
        attention: attention ? (
          <Link className="project-warning-text" href={`/materials?id=${encodeURIComponent(s.sourceId)}&only=attention`}>{attention}</Link>
        ) : (
          <span className="text-muted-foreground">0</span>
        ),
      },
    };
  });
  return (
    <ListPage
      title="教材"
      href={(v) => `/materials?list=${v}`}
      view={view}
      model={{
        columns: SOURCE_COLUMNS,
        rows,
        views: [],
        attention: {
          checked: `${sources.length} 教材の論点を確認`,
          problems: issues.length ? [`教材の一覧に直すところが ${issues.length} 件あります（${issues.slice(0, 3).join(' / ')}）`] : [],
        },
        search: '教材で絞り込む',
      }}
    />
  );
}

/** 教材の詳細の中の移動（論点 ↔ サイトの配線先） */
function DetailTabs({ base, site, sitePages }: { base: string; site: boolean; sitePages: number }) {
  return (
    <ScreenTabs
      tabs={[
        { label: '論点', href: base, active: !site },
        { label: `サイトのページ ${sitePages}`, href: `${base}&view=site`, active: site },
      ]}
      links={[{ label: '教材の一覧', href: '/materials' }]}
    />
  );
}

function Detail({ source, products, only, sitePages, book }: { source: Source; products: (u: Unit) => string[]; only?: string; sitePages: number; book: BookCoverage | null }) {
  const m = sourceSummary(source) as Summary;
  const base = `/materials?id=${encodeURIComponent(source.sourceId)}`;
  const siteCount = (u: Unit) => u.artifacts.filter((a) => a.path.startsWith('content/site/')).length;
  const snsCount = (u: Unit) => u.artifacts.filter((a) => a.path.startsWith('content/sns/')).length;
  const unitRows: ListRow[] = source.units.map((u) => {
    const prods = products(u);
    const contentText = label(u.content) + (u.stale ? '・再確認' : '');
    const warnDecision = (d: string) => ['needed', 'unreviewed'].includes(d);
    return {
      id: u.id,
      views: needsAttention(u) ? [ATTENTION] : [],
      values: {
        need: u.need,
        content: contentText,
        visual: label(u.visual.decision),
        derivative: label(u.derivative.decision),
        backlog: (u.backlogIds ?? []).join(' ') || null,
      },
      cells: {
        need: (
          <DetailSheet trigger={u.need} title={u.need} description={u.id}>
            <DetailList
              items={[
                { label: '本文', value: contentText },
                { label: '図解', value: label(u.visual.decision) },
                { label: 'SNS', value: label(u.derivative.decision) },
                { label: '記事の数', value: siteCount(u) || null },
                { label: 'SNS原稿の数', value: snsCount(u) || null },
                { label: '確認の深さ', value: evidenceLabels[u.evidenceLevel] ?? u.evidenceLevel },
              ]}
            />
            <DetailText title="理由" items={[u.reason]} />
            <DetailText title="図解の理由" items={[u.visual.reason]} />
            <DetailText title="SNSの理由" items={[u.derivative.reason]} />
            <DetailText title="根拠の箇所" items={u.locators} />
            <DetailText title="成果物" items={u.artifacts.map((a) => a.path + (a.state !== 'current' ? `（${a.state === 'missing' ? '実体なし' : '確認後に変更'}）` : ''))} />
            <DetailText title="関連商品" items={prods.map((p) => p.split('/').pop()!)} />
          </DetailSheet>
        ),
        content: <State text={contentText} warn={needsAttention(u)} />,
        visual: <State text={label(u.visual.decision)} warn={warnDecision(u.visual.decision)} />,
        derivative: <State text={label(u.derivative.decision)} warn={warnDecision(u.derivative.decision)} />,
        backlog: (
          <>
            {(u.backlogIds ?? []).map((b) => (
              <Link key={b} href={`/todo?f=backlog&id=${encodeURIComponent(b)}`} className="mr-1.5">
                {b}
              </Link>
            ))}
          </>
        ),
      },
    };
  });
  const breakdown = [
    m.contentBlocked > 0 && `原典待ち ${m.contentBlocked}`,
    m.contentPartial > 0 && `一部対応 ${m.contentPartial}`,
    m.contentUnreviewed > 0 && `未確認 ${m.contentUnreviewed}`,
    m.contentExcluded > 0 && `対象外 ${m.contentExcluded}`,
  ].filter(Boolean).join('・');
  return (
    <>
      <PageHead title={`教材：${source.title}`} />
      <Stack>
        <DetailTabs base={base} site={false} sitePages={sitePages} />
        <StatRow
          items={[
            { label: `本文（論点 ${m.units}）`, value: pct(m.content, m.contentTarget), sub: breakdown || undefined },
            { label: '商品', value: pct(source.units.filter((u) => products(u).length > 0).length, m.units) },
            { label: '図解', value: m.visual, sub: m.visualNeeded ? `あと ${m.visualNeeded} 必要` : undefined },
            { label: 'SNS', value: m.sns, sub: m.snsNeeded ? `あと ${m.snsNeeded} 必要` : undefined },
          ]}
        />
        {book && <BookCoverageLine book={book} />}
        <ListView
          href={(v) => `${base}&only=${v}`}
          view={only}
          model={{
            columns: UNIT_COLUMNS,
            rows: unitRows,
            views: [],
            attention: { checked: `${source.units.length} 論点を確認`, problems: [] },
            search: '論点で絞り込む',
          }}
        />
      </Stack>
    </>
  );
}

function State({ text, warn }: { text: string; warn: boolean }) {
  return warn ? <StatusBadge tone="warn">{text}</StatusBadge> : <span className="small">{text}</span>;
}

function SiteView({ source, wiring, sources }: { source: Source; wiring: Wiring; sources: Source[] }) {
  const pages = wiring.bySource.get(source.sourceId) ?? [];
  const base = `/materials?id=${encodeURIComponent(source.sourceId)}`;
  const titleOf = (id: string) => sources.find((s) => s.sourceId === id)?.title ?? id;
  const sections = new Map<string, SitePage[]>();
  for (const p of pages) {
    const key = `${categoryLabel(p.category)} ＞ ${p.group ? groupLabels[p.group] ?? p.group : '区分なし'}`;
    if (!sections.has(key)) sections.set(key, []);
    sections.get(key)!.push(p);
  }
  const shown = pages.filter((p) => p.impressions > 0).length;
  const measured = Boolean(wiring.gsc.file);
  return (
    <>
      <PageHead title={`教材：${source.title}`} />
      <Stack>
        <DetailTabs base={base} site sitePages={pages.length} />
        <StatRow
          items={[
            { label: '検索で表示あり', value: measured ? `${shown} / ${pages.length}` : '—' },
            { label: '表示', value: measured ? num(pages.reduce((a, p) => a + p.impressions, 0)) : '—', sub: wiring.gsc.period ?? undefined },
            { label: 'クリック', value: measured ? num(pages.reduce((a, p) => a + p.clicks, 0)) : '—' },
          ]}
        />
        {!measured && <Notice tone="warn" label="未取得">検索の表示とクリックはまだ取れていません</Notice>}
        {pages.length === 0 && <p className="m-0 text-sm">この教材を使っているページはありません。</p>}
        {[...sections].map(([key, list]) => (
          <Section key={key} title={`${key}（${list.length} ページ）`}>
            <DataTable
              columns={PAGE_COLUMNS}
              rows={list.map((p): DataTableRow => {
                const others = (wiring.byPage.get(p.slug) ?? []).filter((o) => o.sourceId !== source.sourceId);
                return {
                  id: p.slug,
                  values: {
                    title: p.title,
                    state: p.published ? '公開' : '非公開',
                    units: p.units,
                    impressions: measured ? p.impressions : null,
                    clicks: measured ? p.clicks : null,
                  },
                  cells: {
                    title: (
                      <DetailSheet trigger={p.title} title={p.title} description={p.slug}>
                        <DetailList
                          items={[
                            { label: 'ページ', value: p.url ? <a href={`${SITE_ORIGIN}${p.url}`} target="_blank" rel="noreferrer">開く</a> : null },
                            { label: 'ほかの教材', value: others.length ? others.map((o) => <div key={o.sourceId}><Link href={`/materials?id=${encodeURIComponent(o.sourceId)}&view=site`}>{titleOf(o.sourceId)}</Link></div>) : null },
                          ]}
                        />
                      </DetailSheet>
                    ),
                    state: p.published ? <span className="text-xs">公開</span> : <StatusBadge tone="warn">非公開</StatusBadge>,
                    impressions: measured ? num(p.impressions) : <Dash />,
                    clicks: measured ? num(p.clicks) : <Dash />,
                  },
                };
              })}
              filter={list.length > 30 ? 'ページで絞り込む' : undefined}
            />
          </Section>
        ))}
      </Stack>
    </>
  );
}

/** 原本が全部ページ画像・文字起こしになっているか。内訳はシートに置く。 */
function BookCoverageLine({ book }: { book: BookCoverage }) {
  const ocrDone = book.ocr ? book.ocr.complete + book.ocr.notNeeded : 0;
  const ocrTotal = book.imagedPages ?? 0;
  const ok = book.manifestMatchesPlan && book.ocr && ocrDone === ocrTotal;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <StatusBadge tone={ok ? 'good' : 'warn'}>{ok ? '本の取り込み 済' : '本の取り込み 途中'}</StatusBadge>
      <DetailSheet trigger="取り込みの内訳" title="本の取り込み">
        <DetailList
          items={[
            { label: '原本', value: `${book.pdfPages} 頁` },
            { label: '除外', value: `${book.excludedPdfPages} 頁` },
            { label: 'ページ画像', value: book.imagedPages == null ? '—' : `${book.imagedPages} 頁${book.manifestMatchesPlan === false ? `（計画 ${book.plannedPages} 頁と合わない）` : ''}` },
            { label: '文字起こし', value: `${ocrDone} / ${ocrTotal}` },
            { label: '残り', value: ocrDone < ocrTotal ? (book.ocrUntracked ? '誰も追っていない' : `${book.ocrTracking} で対応`) : null },
          ]}
        />
        <DetailText title="除外の内訳" items={book.exclusions.map((e) => `${e.pages} 頁（分冊 ${e.files.join(',')}）: ${e.reason}`)} />
      </DetailSheet>
    </div>
  );
}
