import { ListPage } from '@/components/list-page';
import { coconalaList } from '@/components/coconala-status-list';
import { kindleList } from '@/components/kindle-status-list';
import { noteList } from '@/components/note-status-list';

export const dynamic = 'force-dynamic';

const CHANNELS = [
  { id: 'note', label: 'note', list: noteList, links: [{ label: '記事', href: '/content/note' }, { label: '画像', href: '/gallery/note' }] },
  { id: 'coconala', label: 'ココナラ', list: coconalaList, links: [{ label: '原稿', href: '/content/content~coconala' }] },
  { id: 'kindle', label: 'Kindle', list: kindleList, links: [{ label: '原稿', href: '/content/content~kindle' }] },
];

/**
 * /product/status — 販売状態（人が手を打つもの）。チャネルはこのページのタブにする（domains.json navRules）。
 * 見せ方は「一覧」の型（components/list-page.tsx）が決め、ここはチャネルごとの中身を渡すだけ。
 */
export default async function ProductStatusPage({ searchParams }: { searchParams: Promise<{ ch?: string; view?: string }> }) {
  const { ch, view } = await searchParams;
  const channel = CHANNELS.find((c) => c.id === ch) ?? CHANNELS[0];
  return (
    <ListPage
      title="販売状態"
      tabs={CHANNELS.map((c) => ({ label: c.label, href: `/product/status?ch=${c.id}`, active: c === channel }))}
      links={channel.links}
      href={(v) => `/product/status?ch=${channel.id}&view=${v}`}
      view={view}
      model={await channel.list()}
    />
  );
}
