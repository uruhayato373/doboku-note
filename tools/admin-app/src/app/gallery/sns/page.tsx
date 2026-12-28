import Link from 'next/link';
import { FilterBar, FilterChip, FilterSelect } from '@/components/admin';
import { Section, Stack } from '@/components/layout';
import Thumb, { Pager, paginate } from '@/components/Thumb';
import { PageHead } from '@/components/ui';
import { scanSnsPacks } from '@/lib/gallery';

export const dynamic = 'force-dynamic';

/** 一覧で 1 パックに出す枚数と 1 ページのパック数（合わせて 60 枚まで）。残りはパックを選んで見る */
const PER_PACK = 12;
const PACKS_PER_PAGE = 5;

const CHANNELS = [
  { id: 'all', label: 'すべて' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'x', label: 'X' },
];

export default async function SnsGallery({
  searchParams,
}: {
  searchParams: Promise<{ ch?: string; pack?: string; page?: string }>;
}) {
  const sp = await searchParams;
  const { packs } = scanSnsPacks();

  const activeCh = sp.ch === 'instagram' || sp.ch === 'x' ? sp.ch : 'all';
  const inChannel = packs.filter((p) => activeCh === 'all' || p.channel === activeCh);
  const one = inChannel.find((p) => p.rel === sp.pack) ?? null;
  const shown = paginate(one ? [one] : inChannel, sp.page, PACKS_PER_PAGE);

  const link = (ch: string, pack?: string, page = 1) => {
    const q = new URLSearchParams();
    if (ch !== 'all') q.set('ch', ch);
    if (pack) q.set('pack', pack);
    if (page > 1) q.set('page', String(page));
    const s = q.toString();
    return '/gallery/sns' + (s ? `?${s}` : '');
  };

  return (
    <>
      <PageHead title="SNS 画像" sub={`${inChannel.length} パック`} />
      <Stack>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <FilterBar className="mb-0!">
            {CHANNELS.map((c) => (
              <FilterChip key={c.id} href={link(c.id)} active={activeCh === c.id}>
                {c.label}
              </FilterChip>
            ))}
          </FilterBar>
          <FilterSelect
            label="パック"
            options={[
              { label: 'すべて', href: link(activeCh), active: !one },
              ...inChannel.map((p) => ({ label: p.label, href: link(activeCh, p.rel), active: one?.rel === p.rel, count: p.images.length })),
            ]}
          />
        </div>

        {inChannel.length === 0 ? <p className="text-sm text-muted-foreground">該当なし</p> : null}
        {shown.items.map((p) => (
          <Section key={p.rel} title={p.label}>
            <div className="gallery small">
              {(one ? p.images : p.images.slice(0, PER_PACK)).map((img) => (
                <Thumb key={img.url || img.name} url={img.url} name={img.name} video={img.video} offloaded={img.state === 'offloaded'} bucket={img.bucket} bare={img.state !== 'offloaded'} />
              ))}
            </div>
            {!one && p.images.length > PER_PACK ? (
              <p className="m-0 text-xs">
                <Link href={link(activeCh, p.rel)}>{p.images.length} 点すべて見る</Link>
              </p>
            ) : null}
          </Section>
        ))}
        <Pager page={shown.page} pages={shown.pages} href={(n) => link(activeCh, undefined, n)} />
      </Stack>
    </>
  );
}
