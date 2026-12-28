import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import Link from 'next/link';
import { DataTable, DetailList, DetailSheet, DetailText, type DataTableColumn, type DataTableRow, StatusBadge, TableBody, TableCell, TableFrame, TableHead, TableHeader, TableRow, type Tone, type UpTo5, FilterBar, FilterChip, FilterSelect, ScreenTabs } from '@/components/admin';
import { Section, Stack } from '@/components/layout';
import { PageHead } from '@/components/ui';
import { findRepoRoot } from '@/lib/repo-root';
import { loadSeriesConfig, seriesContext, seriesView, validateSeries, loadBasis, validateBasis, basisView, imageProgress, chapterPages, loadOutlines, outlineIssues, PLAN_LABELS, STATE_LABELS, STAGE_LABELS, OUTLINE_LABELS } from '../../../../../../scripts/lib/content-series.mjs';
import { siteSlugOf } from '../../../../../../scripts/lib/content-expansion.mjs';
import { publicPathFromSlug } from '../../../../../../scripts/lib/url-normalization.mjs';
import { parseBacklog } from '../../../../../../scripts/lib/backlog-lib.mjs';
import { TODO_ROOT } from '../../../../../../scripts/lib/repository-paths.mjs';
import { SITE_ORIGIN } from '../../../../../../scripts/lib/site-identity.mjs';

export const dynamic = 'force-dynamic';

type Article = { path: string; exists: boolean; published: boolean };
type Visual = { kind: 'figure' | 'photo'; subject: string; figKey?: string; crop?: { book: string; id: string }; skip?: string };
type Progress = {
  pages: { pages: number; pending: number; notNeeded: number; done: number; crops: number };
  crops: { book: string; id: string; page: string; caption: string | null; path: string; linked: boolean }[];
  unlinkedCrops: number;
  visuals: (Visual & { stage: keyof typeof STAGE_LABELS })[];
  stages: Record<string, number>;
};
type OutlineSummary = { status: keyof typeof OUTLINE_LABELS; points: number; withPrimary: number; urlRefs: number; bookRefs: number; path: string | null; approvedAt?: string | null };
type OutlineRef = { kind: 'id' | 'url' | 'book' | 'invalid'; id?: string; detail?: string; value?: string; book?: string; unit?: string; note?: string };
type Outline = { path: string; front: Record<string, string>; sections: Record<string, string[]>; points: { text: string; refs: OutlineRef[] }[] };
type Item = {
  id: string; title: string; plan: keyof typeof PLAN_LABELS; state: keyof typeof STATE_LABELS; outline: OutlineSummary | null;
  sources?: string[]; links?: string[]; wave?: number; note?: string; reason?: string; articles: Article[]; visuals?: Visual[];
};
type Summary = { items: number; newTotal: number; published: number; draft: number; planned: number; strengthen: number; existing: number; excluded: number; missing: number };
type Series = {
  id: string; title: string; audience: string; area: string; policy: string; gate?: string;
  sections: { title: string; items: Item[] }[]; summary: Summary;
};
type Card = { id: string; title: string };

const BOOK_COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'book', label: '書籍' },
  { key: 'units', label: '項目', num: true },
  { key: 'series', label: 'シリーズの章', num: true },
  { key: 'article', label: 'ほかの記事', num: true },
  { key: 'excluded', label: '使わない（理由つき）', num: true },
];

const VISUAL_COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'plan', label: '図・写真の計画' },
  { key: 'stage', label: '段階' },
  { key: 'crop', label: '元の切り出し図' },
  { key: 'place', label: '置き場' },
];

const STAGE_TONE: Record<string, Tone> = {
  embedded: 'good', created: 'info', unreviewed: 'warn', failed: 'bad', cropped: 'info', planned: 'neutral', 'crop-missing': 'bad', skipped: 'neutral',
};
const STATE_TONE: Record<string, Tone> = {
  published: 'good', existing: 'good', draft: 'warn', strengthen: 'info', planned: 'neutral', excluded: 'neutral', missing: 'bad',
};

/** バックログのカードのうち、本文か題にシリーズの id を書いたもの（台帳からはカード番号を指さない）。 */
function cardsBySeries(seriesIds: string[]): Map<string, Card[]> {
  const out = new Map<string, Card[]>(seriesIds.map((id) => [id, []]));
  const file = join(TODO_ROOT, 'backlog.md');
  if (!existsSync(file)) return out;
  const cards = parseBacklog(readFileSync(file, 'utf8')) as { id: string | null; title: string; body: string }[];
  for (const c of cards) {
    if (!c.id) continue;
    for (const id of seriesIds) if (`${c.title}\n${c.body}`.includes(id)) out.get(id)!.push({ id: c.id, title: c.title });
  }
  return out;
}

function articleLink(a: Article) {
  const slug = siteSlugOf(a.path) as string | null;
  const url = slug ? (publicPathFromSlug(slug) as string | null) : null;
  const label = slug ?? a.path;
  if (!a.exists) return <span className="text-muted-foreground">{label}（未作成）</span>;
  return url && a.published ? <a href={`${SITE_ORIGIN}${url}`} target="_blank" rel="noreferrer">{label}</a> : <span>{label}（非公開）</span>;
}

/**
 * /content/series — サイト記事のシリーズ企画（read-only）。
 * 正本は config/content-series.json（目次・計画・根拠）。状態は台帳に書かず、記事ファイルの有無と published から
 * scripts/lib/content-series.mjs が出す。判断の記録は各シリーズの policy、実行はバックログのカード。
 */
export default async function SeriesPage({ searchParams }: { searchParams: Promise<{ item?: string; s?: string; show?: string }> }) {
  const { item: focus, s: tab, show } = await searchParams;
  const root = findRepoRoot();
  const config = loadSeriesConfig(root);
  const ctx = seriesContext(root);
  const basis = loadBasis(root);
  const outlineSet = loadOutlines(root, config) as { outlines: Map<string, Outline>; stray: string[] };
  const issues = [...(validateSeries(config, ctx) as string[]), ...(validateBasis(basis, config, ctx) as string[]), ...(outlineIssues(outlineSet, ctx) as string[])];
  const view = seriesView(config, ctx.stateOf, outlineSet.outlines, ctx) as unknown as Series[];
  const bv = basisView(basis) as { byItem: Map<string, Record<string, number>>; byBook: Record<string, { units: number; series: number; article: number; excluded: number }> };
  const progress = imageProgress(view, basis, ctx) as Map<string, Progress>;
  const bookDir = new Map((ctx.referenceSources as { id: string; bookBundle?: { directory: string } }[]).map((r) => [r.id, r.bookBundle?.directory ?? null]));
  const pagesByItem = chapterPages(basis, ctx) as Map<string, { pages: { book: string; page: string; cropStatus: string | null }[] }>;
  const chapterPagesOf = (key: string) => pagesByItem.get(key)?.pages ?? [];
  const pageList = (key: string) => {
    const [sid, iid] = key.split('/');
    return { item: view.find((x) => x.id === sid)?.sections.flatMap((sec) => sec.items).find((x) => x.id === iid) ?? null };
  };
  const shortTitle = new Map((ctx.referenceSources as { id: string; shortTitle?: string; title: string }[]).map((r) => [r.id, r.shortTitle ?? r.title]));
  const current = tab === 'books' ? 'books' : view.some((x) => x.id === tab) ? (tab as string) : (view[0]?.id ?? 'books');
  const listHref = (id: string) => `/content/series?s=${encodeURIComponent(id)}`;

  // ?item= は 1 章の骨子と画像だけを出す（一覧は出さない）
  if (focus && (outlineSet.outlines.get(focus) || progress.get(focus))) {
    const title = pageList(focus).item?.title ?? focus;
    const outline = outlineSet.outlines.get(focus);
    const images = progress.get(focus);
    return (
      <>
        <PageHead title={`${focus.split('/')[1]} ${title}`} />
        <Stack>
          <ScreenTabs tabs={[]} links={[{ label: 'シリーズの一覧', href: listHref(focus.split('/')[0]!) }]} />
          {outline && <ItemOutline o={outline} />}
          {images && <ItemImages p={images} bookDir={bookDir} shortTitle={shortTitle} pages={chapterPagesOf(focus)} />}
        </Stack>
      </>
    );
  }

  const s = view.find((x) => x.id === current);
  const cards = cardsBySeries(view.map((x) => x.id));
  const related = s ? (cards.get(s.id) ?? []) : [];
  const items = s ? s.sections.flatMap((sec) => sec.items) : [];
  const remaining = (it: Item) => !['published', 'existing', 'excluded'].includes(it.state);
  const rest = items.filter(remaining).length;
  const showRest = show === 'all' ? false : show === 'rest' || rest > 0;

  return (
    <>
      <PageHead title="シリーズ企画" />
      <Stack>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <FilterSelect
            label="シリーズ"
            options={[
              ...view.map((x) => ({ label: x.title, href: listHref(x.id), active: x.id === current })),
              { label: '書籍の割り当て', href: listHref('books'), active: current === 'books' },
            ]}
          />
          {s && (
            <>
              <FilterBar className="mb-0!">
                <FilterChip href={`${listHref(s.id)}&show=rest`} active={showRest}>未公開 {rest}</FilterChip>
                <FilterChip href={`${listHref(s.id)}&show=all`} active={!showRest}>すべて {items.length}</FilterChip>
              </FilterBar>
              <span className="text-sm">
                <DetailSheet trigger="このシリーズの詳細" title={s.title}>
                  <DetailList
                    items={[
                      { label: '新規', value: `${s.summary.newTotal}（公開 ${s.summary.published}・下書き ${s.summary.draft}）` },
                      { label: '補強待ち', value: s.summary.strengthen },
                      { label: '既存', value: s.summary.existing },
                      { label: '関連カード', value: related.length ? related.map((c) => <div key={c.id}><Link href={`/todo?f=backlog&id=${encodeURIComponent(c.id)}`}>{c.id}</Link> {c.title}</div>) : null },
                    ]}
                  />
                  <DetailText title="着手の条件" items={[s.gate]} />
                </DetailSheet>
              </span>
            </>
          )}
          {issues.length > 0 && (
            <span className="inline-flex items-center gap-2 text-sm">
              <StatusBadge tone="bad">直すところ {issues.length} 件</StatusBadge>
              <DetailSheet trigger="内容" title="直すところ">
                <DetailText title="内容" items={issues} />
              </DetailSheet>
            </span>
          )}
        </div>

        {current === 'books' && (
          <DataTable
            columns={BOOK_COLUMNS}
            rows={Object.entries(bv.byBook).map(([id, t]): DataTableRow => ({
              id,
              values: { book: shortTitle.get(id) ?? id, units: t.units, series: t.series, article: t.article, excluded: t.excluded },
              cells: { book: <Link href={`/materials?id=${encodeURIComponent(id)}`}>{shortTitle.get(id) ?? id}</Link> },
            }))}
            filter="書籍で絞り込む"
          />
        )}

        {s && (showRest && rest === 0 ? (
          <p className="m-0 text-sm text-muted-foreground">未公開の章はありません。</p>
        ) : (
          <TableFrame>
            <TableHeader>
              <TableRow>
                <TableHead>章</TableHead>
                <TableHead>項目</TableHead>
                <TableHead>状態</TableHead>
                <TableHead>骨子</TableHead>
                <TableHead>記事</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {s.sections.flatMap((sec) => {
                const shown = showRest ? sec.items.filter(remaining) : sec.items;
                if (!shown.length) return [];
                return [
                  <TableRow key={`${s.id}:${sec.title}`}>
                    <TableHead colSpan={5} scope="rowgroup">{sec.title}</TableHead>
                  </TableRow>,
                  ...shown.map((it) => (
                    <TableRow key={`${s.id}:${it.id}`} className="align-top">
                      <TableCell className="whitespace-nowrap">{it.id}</TableCell>
                      <TableCell className="whitespace-normal">
                        <DetailSheet trigger={it.title} title={it.title} description={`${s.title} ${it.id}`}>
                          <DetailList
                            items={[
                              { label: '計画', value: PLAN_LABELS[it.plan] },
                              { label: '波', value: it.wave ? `第${it.wave}波` : null },
                              { label: '読者', value: s.audience },
                              { label: '置き場', value: `/${s.area}/` },
                              { label: '教材', value: Object.entries(bv.byItem.get(`${s.id}/${it.id}`) ?? {}).map(([b, n]) => <div key={b}>{shortTitle.get(b) ?? b} {n}</div>) },
                              { label: '記事', value: it.articles.map((a) => <div key={a.path}>{articleLink(a)}</div>) },
                              { label: '画像', value: <ImageCell p={progress.get(`${s.id}/${it.id}`)} href={`${listHref(s.id)}&item=${encodeURIComponent(`${s.id}/${it.id}`)}`} /> },
                              { label: '根拠', value: (it.sources ?? []).join(' ') },
                            ]}
                          />
                          <DetailText title="理由" items={[it.reason ?? it.note]} />
                          <DetailText title="詳しくは" items={(it.links ?? []).map((l) => siteSlugOf(l) ?? l)} />
                        </DetailSheet>
                      </TableCell>
                      <TableCell className="whitespace-nowrap"><StatusBadge tone={STATE_TONE[it.state]}>{STATE_LABELS[it.state]}</StatusBadge></TableCell>
                      <TableCell className="whitespace-nowrap">
                        <OutlineCell o={it.outline} href={`${listHref(s.id)}&item=${encodeURIComponent(`${s.id}/${it.id}`)}`} />
                      </TableCell>
                      <TableCell className="tabular-nums">{it.articles.length || <span className="text-muted-foreground">—</span>}</TableCell>
                    </TableRow>
                  )),
                ];
              })}
            </TableBody>
          </TableFrame>
        ))}
      </Stack>
    </>
  );
}

/** 章の行の「画像」: 頁・切り出し図・計画の段階を 3 行で（詳しくは ?item=）。 */
function ImageCell({ p, href }: { p?: Progress; href: string }) {
  if (!p || (p.pages.pages === 0 && p.visuals.length === 0)) return <span className="text-muted-foreground">—</span>;
  const stages = Object.entries(p.stages).filter(([, n]) => n > 0);
  return (
    <div className="whitespace-nowrap">
      <div>頁 {p.pages.pages}（待ち {p.pages.pending}・図なし {p.pages.notNeeded}・済み {p.pages.done}）</div>
      <div>切り出し図 {p.crops.length}{p.unlinkedCrops > 0 && <span className="project-warning-text">（未対応 {p.unlinkedCrops}）</span>}</div>
      <div className="flex flex-wrap gap-1">
        {stages.map(([st, n]) => <StatusBadge key={st} tone={STAGE_TONE[st]}>{STAGE_LABELS[st as keyof typeof STAGE_LABELS]} {n}</StatusBadge>)}
      </div>
      <Link href={href}>詳しく</Link>
    </div>
  );
}

/** 1 章の画像の詳しい状態: 図・写真の計画（段階・元の切り出し図・置き場）と、章の頁の切り出し図・切り出し待ちの頁。 */
function ItemImages({ p, bookDir, shortTitle, pages }: {
  p: Progress; bookDir: Map<string, string | null>; shortTitle: Map<string, string>;
  pages: { book: string; page: string; cropStatus: string | null }[];
}) {
  const mediaUrl = (book: string, rel: string) => {
    const dir = bookDir.get(book);
    return dir ? `/media/book/${encodeURIComponent(dir)}/${rel.split('/').map(encodeURIComponent).join('/')}` : null;
  };
  const pending = pages.filter((x) => x.cropStatus !== 'complete' && x.cropStatus !== 'not-needed');
  return (
    <Section title="画像の進み具合">
      <p className="m-0 text-sm text-muted-foreground">
        頁 {p.pages.pages}（切り出し待ち {p.pages.pending}・図なし {p.pages.notNeeded}・済み {p.pages.done}） · 切り出し図 {p.crops.length}（未対応 {p.unlinkedCrops}） · 計画 {p.visuals.length}
      </p>
      <DataTable
        columns={VISUAL_COLUMNS}
        rows={p.visuals.map((v): DataTableRow => {
          const crop = v.crop ? p.crops.find((c) => c.book === v.crop!.book && c.id === v.crop!.id) : null;
          const src = crop ? mediaUrl(crop.book, crop.path) : null;
          return {
            id: v.subject,
            values: {
              plan: `${v.kind === 'photo' ? '写真' : '図'}：${v.subject}${v.skip ? ` 使わない理由: ${v.skip}` : ''}`,
              stage: STAGE_LABELS[v.stage],
              crop: v.crop ? `${v.crop.book}/${v.crop.id}` : null,
              place: v.figKey ?? null,
            },
            cells: {
              plan: <div className="text-xs">{v.kind === 'photo' ? '写真' : '図'}：{v.subject}{v.skip && <div className="text-muted-foreground">使わない理由: {v.skip}</div>}</div>,
              stage: <StatusBadge tone={STAGE_TONE[v.stage]}>{STAGE_LABELS[v.stage]}</StatusBadge>,
              crop: <span className="text-xs">{src ? <a href={src} target="_blank" rel="noreferrer"><img src={src} alt={crop?.caption ?? v.crop?.id ?? ''} className="max-h-24" /></a> : (v.crop ? `${v.crop.book}/${v.crop.id}` : '—')}</span>,
              place: <span className="text-xs">{v.figKey ?? '—'}</span>,
            },
          };
        })}
        emptyText="計画なし"
      />
      <div className="small mt-3 mb-1">この章の頁から切り出した図（{p.crops.length}）</div>
      {p.crops.length === 0 ? <div className="text-xs text-muted-foreground">なし</div> : (
        <div className="flex flex-wrap gap-2">
          {p.crops.map((c) => {
            const src = mediaUrl(c.book, c.path);
            return (
              <figure key={`${c.book}/${c.id}`} className="text-xs w-40">
                {src && <a href={src} target="_blank" rel="noreferrer"><img src={src} alt={c.caption ?? c.id} className="max-h-28" /></a>}
                <figcaption className={c.linked ? 'text-muted-foreground' : 'project-warning-text'}>{shortTitle.get(c.book) ?? c.book} {c.page} {c.id}{c.linked ? '' : '（未対応）'}</figcaption>
              </figure>
            );
          })}
        </div>
      )}
      <div className="small mt-3 mb-1">切り出し待ちの頁（{pending.length}）</div>
      <div className="text-xs flex flex-wrap gap-x-2">
        {pending.map((x) => {
          const href = mediaUrl(x.book, `pages/${x.page}.jpg`);
          return href ? <a key={`${x.book}/${x.page}`} href={href} target="_blank" rel="noreferrer">{shortTitle.get(x.book) ?? x.book} {x.page}</a> : <span key={`${x.book}/${x.page}`}>{x.book} {x.page}</span>;
        })}
      </div>
    </Section>
  );
}

const OUTLINE_TONE: Record<string, Tone> = { approved: 'good', draft: 'warn', none: 'neutral' };

/** 章の行の「骨子」: 状態と、一次資料のある論点の数（詳しくは ?item=）。 */
function OutlineCell({ o, href }: { o: OutlineSummary | null; href: string }) {
  if (!o || o.status === 'none') return <span className="text-muted-foreground">{OUTLINE_LABELS.none}</span>;
  return (
    <Link href={href} title={`論点 ${o.points}・一次資料 ${o.withPrimary}${o.urlRefs > 0 ? `・URL だけ ${o.urlRefs}` : ''}`}>
      <StatusBadge tone={OUTLINE_TONE[o.status]}>{OUTLINE_LABELS[o.status]}</StatusBadge>
    </Link>
  );
}

/** ?item= の骨子: 論点と根拠（URL はリンク・台帳の id と本の項目はそのまま）。 */
function ItemOutline({ o }: { o: Outline }) {
  const status = o.front.status === 'approved' ? 'approved' : 'draft';
  const refText = (r: OutlineRef) => {
    if (r.kind === 'url') return <a href={r.value} target="_blank" rel="noreferrer">{r.value}</a>;
    if (r.kind === 'book') return <code>{r.book}/{r.unit}</code>;
    if (r.kind === 'id') return <code>{r.id}{r.detail}</code>;
    return <span className="project-warning-text">{r.value}</span>;
  };
  const other = Object.entries(o.sections).filter(([h]) => h !== '論点');
  return (
    <Section title="骨子">
      <div className="text-sm text-muted-foreground">
        <StatusBadge tone={OUTLINE_TONE[status]}>{OUTLINE_LABELS[status]}</StatusBadge>{' '}
        {o.front.approvedAt ? `確認日 ${o.front.approvedAt}` : ''}
      </div>
      <ol className="text-sm">
        {o.points.map((p, i) => (
          <li key={i} className="mb-1">
            <div>{p.text}</div>
            <ul className="text-xs text-muted-foreground">
              {p.refs.map((r, j) => <li key={j}>{r.kind === 'book' ? '本: ' : '根拠: '}{refText(r)} {r.note}</li>)}
              {p.refs.length === 0 && <li className="project-warning-text">根拠が無い</li>}
            </ul>
          </li>
        ))}
      </ol>
      {other.map(([h, lines]) => (
        <div key={h} className="mt-2 text-sm">
          <div className="font-medium">{h}</div>
          <pre className="whitespace-pre-wrap text-xs text-muted-foreground">{lines.join('\n').trim()}</pre>
        </div>
      ))}
    </Section>
  );
}

