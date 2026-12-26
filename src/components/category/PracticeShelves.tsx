import LinkTile from '@/components/ui/LinkTile/LinkTile';
import { CurriculumList, CurriculumSection } from '@/components/category/CurriculumSections';
import type { CurriculumBlockResolved } from '@/lib/category-curriculum';
import { handbookPath, practiceShelves, publishedHandbooks } from '@/lib/practice-handbook';

type Shelf = NonNullable<ReturnType<typeof practiceShelves>>[number];

/** 「自治体の土木担当（事業を進める）」は棚の中では後ろだけで通じる。スマホでは前半だけ残って見分けられない */
const shelfLabel = (label: string | undefined) =>
  label?.replace(/^自治体の土木担当の実務演習（(.+)）$/, '演習: $1').replace(/^自治体の土木担当（(.+)）$/, '$1');

/** 棚に置き忘れた区分は、黙って落とさず最後の棚に出す */
function placeBlocks(shelves: readonly Shelf[], blocks: readonly CurriculumBlockResolved[]) {
  const placed = new Set(shelves.flatMap((s) => s.blocks));
  const rest = blocks.filter((b) => !placed.has(b.id));
  return [
    ...shelves.map((s) => ({ ...s, handbooks: s.handbooks ?? [], blocks: s.blocks.flatMap((id) => blocks.find((b) => b.id === id) ?? []) })),
    ...(rest.length > 0 ? [{ id: 'others', title: 'その他の実務ノート', description: '', handbooks: [], blocks: rest }] : []),
  ];
}

/** 実務トップ。仕事の種類で 5 つの棚に分け、区分は題名で並べて開いて読む */
export default function PracticeShelves({ shelves, blocks }: { shelves: readonly Shelf[]; blocks: readonly CurriculumBlockResolved[] }) {
  const placed = placeBlocks(shelves, blocks);
  const handbooks = publishedHandbooks();
  return (
    <>
      <nav aria-label="仕事の種類から選ぶ" data-cta="nav" data-cta-label="practice-shelves">
        <ul className="grid gap-3 sm:grid-cols-2">
          {placed.map((s) => (
            <li key={s.id}><LinkTile href={`#sec-${s.id}`} title={s.title} description={s.description || undefined} /></li>
          ))}
        </ul>
      </nav>
      {placed.map((s) => {
        const books = handbooks.filter((h) => s.handbooks.includes(h.id));
        return (
          <CurriculumSection key={s.id} id={s.id} title={s.title} description={s.description}>
            {books.length > 0 && (
              <ul className="mb-4 grid gap-3 sm:grid-cols-2" data-cta="nav" data-cta-label="practice-handbook" data-cta-placement="practice-top">
                {books.map((h) => <li key={h.id}><LinkTile href={handbookPath(h)} title={h.title} description={h.chapters.map((c) => c.title).join('・')} headingLevel="h3" /></li>)}
              </ul>
            )}
            <CurriculumList blocks={s.blocks.map((b) => ({ ...b, label: shelfLabel(b.label) }))} collapsible cardAdKey={`shelf-${s.id}`} />
          </CurriculumSection>
        );
      })}
    </>
  );
}
