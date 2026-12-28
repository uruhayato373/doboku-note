import { FilterSelect } from '@/components/admin';
import { Stack } from '@/components/layout';
import Thumb, { Pager, paginate } from '@/components/Thumb';
import { PageHead } from '@/components/ui';
import { GROUP_LABEL, scanOgp } from '@/lib/gallery';

export const dynamic = 'force-dynamic';

export default async function OgpGallery({
  searchParams,
}: {
  searchParams: Promise<{ cat?: string; group?: string; page?: string }>;
}) {
  const sp = await searchParams;
  const { items, catLabel } = scanOgp();

  const cats = [...new Set(items.map((i) => i.category))].sort();
  const activeCat = cats.includes(sp.cat ?? '') ? sp.cat! : 'all';
  const activeGroup = sp.group && GROUP_LABEL[sp.group] ? sp.group : 'all';

  const filtered = items.filter(
    (i) => (activeCat === 'all' || i.category === activeCat) && (activeGroup === 'all' || i.group === activeGroup),
  );
  const shown = paginate(filtered, sp.page);

  const link = (cat: string, group: string, page = 1) => {
    const q = new URLSearchParams();
    if (cat !== 'all') q.set('cat', cat);
    if (group !== 'all') q.set('group', group);
    if (page > 1) q.set('page', String(page));
    const s = q.toString();
    return '/gallery/ogp' + (s ? `?${s}` : '');
  };

  return (
    <>
      <PageHead title="OGP 画像" sub={items.length === 0 ? undefined : `${filtered.length} 枚`} />
      <Stack>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          <FilterSelect
            label="資格"
            options={['all', ...cats].map((c) => ({ label: c === 'all' ? 'すべて' : (catLabel[c] ?? c), href: link(c, activeGroup), active: activeCat === c }))}
          />
          <FilterSelect
            label="分類"
            options={[['all', 'すべて'], ...Object.entries(GROUP_LABEL)].map(([g, label]) => ({ label: label!, href: link(activeCat, g!), active: activeGroup === g }))}
          />
        </div>

        {filtered.length === 0 ? (
          <p className="text-sm text-muted-foreground">{items.length === 0 ? 'OGP 画像は手元に無い' : '該当なし'}</p>
        ) : (
          <div className="gallery">
            {shown.items.map((i) => (
              <Thumb key={i.rel} url={i.url} name={i.title} />
            ))}
          </div>
        )}
        <Pager page={shown.page} pages={shown.pages} href={(p) => link(activeCat, activeGroup, p)} />
      </Stack>
    </>
  );
}
