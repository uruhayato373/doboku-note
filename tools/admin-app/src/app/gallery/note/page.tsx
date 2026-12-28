import { FilterSelect } from '@/components/admin';
import { Stack } from '@/components/layout';
import Thumb, { Pager, paginate } from '@/components/Thumb';
import { PageHead } from '@/components/ui';
import { scanNoteImages, type NoteImageItem } from '@/lib/gallery';

export const dynamic = 'force-dynamic';

const KINDS = [
  { key: 'all', label: 'すべて' },
  { key: 'cover', label: 'カバー' },
  { key: 'figure', label: '図' },
];

/** 画像の名前は記事のフォルダ名（どれも cover.png で、ファイル名では見分けられない）。図は番号を足す */
function caption(i: NoteImageItem): string {
  const dirs = i.rel.split('/').slice(0, -1).filter((d) => d !== 'img');
  const article = dirs.at(-1) ?? i.seg;
  return i.kind === 'cover' ? article : `${article}・${i.name.replace(/\.(png|svg)$/, '')}`;
}

export default async function NoteGallery({
  searchParams,
}: {
  searchParams: Promise<{ seg?: string; kind?: string; page?: string }>;
}) {
  const sp = await searchParams;
  const { items, segs } = scanNoteImages();

  const activeSeg = segs.includes(sp.seg ?? '') ? sp.seg! : 'all';
  const activeKind = sp.kind === 'cover' || sp.kind === 'figure' ? sp.kind : 'all';

  const filtered = items.filter(
    (i) => (activeSeg === 'all' || i.seg === activeSeg) && (activeKind === 'all' || i.kind === activeKind),
  );
  const shown = paginate(filtered, sp.page);

  const link = (seg: string, kind: string, page = 1) => {
    const q = new URLSearchParams();
    if (seg !== 'all') q.set('seg', seg);
    if (kind !== 'all') q.set('kind', kind);
    if (page > 1) q.set('page', String(page));
    const s = q.toString();
    return '/gallery/note' + (s ? `?${s}` : '');
  };

  return (
    <>
      <PageHead title="note 画像" sub={`${filtered.length} 枚`} />
      <Stack>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          <FilterSelect
            label="資格"
            options={['all', ...segs].map((s) => ({ label: s === 'all' ? 'すべて' : s, href: link(s, activeKind), active: activeSeg === s }))}
          />
          <FilterSelect label="種類" options={KINDS.map((k) => ({ label: k.label, href: link(activeSeg, k.key), active: activeKind === k.key }))} />
        </div>

        {filtered.length === 0 ? (
          <p className="text-sm text-muted-foreground">該当なし</p>
        ) : (
          <div className="gallery">
            {shown.items.map((i) => (
              <Thumb key={i.rel} url={i.url} name={caption(i)} tall={i.kind === 'cover'} offloaded={i.state === 'offloaded'} bucket={i.bucket} />
            ))}
          </div>
        )}
        <Pager page={shown.page} pages={shown.pages} href={(p) => link(activeSeg, activeKind, p)} />
      </Stack>
    </>
  );
}
