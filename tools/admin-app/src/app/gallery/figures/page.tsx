import { FilterSelect } from '@/components/admin';
import { Stack } from '@/components/layout';
import Thumb, { Pager, paginate } from '@/components/Thumb';
import { publicPathFromSlug } from '../../../../../../scripts/lib/url-normalization.mjs';
import { PageHead } from '@/components/ui';
import { scanFigures, type FigureItem } from '@/lib/gallery';
import { SITE_ORIGIN } from '../../../../../../scripts/lib/site-identity.mjs';

export const dynamic = 'force-dynamic';

const KINDS = [
  { key: 'svg', label: 'SVG' },
  { key: 'raster', label: '画像' },
] as const;

/** 一覧・絞り込み用の短い記事名（資格名の前置きと「 — 」「｜」以降の副題を落とす）。 */
function shortTitle(title: string, label: string | undefined): string {
  if (title.endsWith('-_shared')) return label ? `${label}の共通画像` : '共通の画像';
  const t = title.split(/\s+—\s+|｜/)[0];
  return (label && t.startsWith(label) ? t.slice(label.length) : t).trim() || title;
}

/** 記事図版の目視確認用。図は記事ごとにまとめ、白地で並べるだけ（品質判定は CLI 側）。 */
export default async function FiguresGallery({
  searchParams,
}: {
  searchParams: Promise<{ cat?: string; doc?: string; kind?: string; page?: string }>;
}) {
  const sp = await searchParams;
  const { items, catLabel } = scanFigures();

  const cats = [...new Set(items.map((i) => i.category))].sort();
  const cat = cats.includes(sp.cat ?? '') ? sp.cat! : null;
  const kind = KINDS.some((k) => k.key === sp.kind) ? sp.kind! : null;
  const inCat = items.filter((i) => !cat || i.category === cat);
  const docKeys = [...new Set(inCat.map((i) => i.docSlug))];
  const doc = cat && docKeys.includes(sp.doc ?? '') ? sp.doc! : null;
  const shown = inCat.filter((i) => (!doc || i.docSlug === doc) && (!kind || i.kind === kind));

  const href = (patch: Partial<Record<'cat' | 'doc' | 'kind' | 'page', string | null>>) => {
    const next = { cat, doc, kind, page: null, ...patch };
    if ('cat' in patch) next.doc = null;
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(next)) if (v) q.set(k, v);
    const s = q.toString();
    return '/gallery/figures' + (s ? `?${s}` : '');
  };
  const count = (list: FigureItem[], pred: (i: FigureItem) => boolean) => list.filter(pred).length;
  const select = (label: string, key: 'cat' | 'doc' | 'kind', cur: string | null, list: { key: string; label: string; count: number }[]) => (
    <FilterSelect
      label={label}
      options={[
        { label: 'すべて', href: href({ [key]: null }), active: !cur },
        ...list.map((o) => ({ label: o.label, count: o.count, href: href({ [key]: o.key }), active: cur === o.key })),
      ]}
    />
  );

  const page = paginate(shown, sp.page);
  const byDoc = new Map<string, FigureItem[]>();
  for (const i of page.items) byDoc.set(i.docSlug, [...(byDoc.get(i.docSlug) ?? []), i]);

  return (
    <>
      <PageHead title="記事図版" sub={`${shown.length} 枚`} />
      <Stack>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {select('資格', 'cat', cat, cats.map((c) => ({ key: c, label: catLabel[c] ?? c, count: count(items, (i) => i.category === c) })))}
          {cat
            ? select('記事', 'doc', doc, docKeys.map((d) => ({ key: d, label: shortTitle(inCat.find((i) => i.docSlug === d)!.docTitle, catLabel[cat]), count: count(inCat, (i) => i.docSlug === d) })))
            : null}
          {select('種類', 'kind', kind, KINDS.map((k) => ({ ...k, count: count(inCat, (i) => i.kind === k.key) })))}
        </div>
        {shown.length === 0 ? <p className="text-sm text-muted-foreground">該当なし</p> : null}
        {[...byDoc].map(([slug, list]) => (
          <section key={slug} className="flex flex-col gap-2">
            <h3 className="m-0 flex items-baseline gap-3 text-sm font-semibold">
              <span>{shortTitle(list[0]!.docTitle, catLabel[list[0]!.category])}</span>
              <a href={`${SITE_ORIGIN}${publicPathFromSlug(slug) ?? `/docs/${slug}`}`} target="_blank" rel="noreferrer" className="text-xs font-normal">
                サイトで開く
              </a>
            </h3>
            <div className="gallery small">
              {list.map((i) => (
                <Thumb key={i.rel} url={i.url} name={i.rel} href={i.url} paper bare />
              ))}
            </div>
          </section>
        ))}
        <Pager page={page.page} pages={page.pages} href={(n) => href({ page: n > 1 ? String(n) : null })} />
      </Stack>
    </>
  );
}
