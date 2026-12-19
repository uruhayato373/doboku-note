import type { CurriculumBlock } from '../../src/config/category-curriculum';
import type { PracticePosition } from '../../src/lib/practice-textbook';

/** /practice の既存の分類と手動の並べ替えを保ち、新規記事だけを同じ章の隣に補う。 */
export function addPracticeLessons(blocks: CurriculumBlock[], chapters: PracticePosition['book']['chapters']) {
  const assigned = new Map(blocks.flatMap(b => b.slugs.map(slug => [slug, b] as const)));
  const added: string[] = [];
  for (const chapter of chapters) {
    const slugs = chapter.items.map(doc => doc.slug.replace(/^civil-practice-/, ''));
    for (const [i, slug] of slugs.entries()) {
      if (assigned.has(slug)) continue;
      const prev = slugs[i - 1];
      const next = slugs.slice(i + 1).find(s => assigned.has(s));
      const neighbor = prev ?? next;
      const block = neighbor && assigned.get(neighbor);
      if (block && neighbor) {
        block.slugs.splice(block.slugs.indexOf(neighbor) + (prev ? 1 : 0), 0, slug);
        assigned.set(slug, block);
      } else {
        // 新しい章に最初の 1 本を置く。離れた章の分類には混ぜない。
        const id = `municipal-${chapter.anchor}`;
        if (blocks.some(b => b.id === id)) throw new Error(`分類の id が重複しています: ${id}`);
        const fresh = { id, label: `自治体の土木担当（${chapter.title}）`, slugs: [slug] };
        const last = blocks.findLastIndex(b => b.id === 'municipal' || b.id.startsWith('municipal-'));
        blocks.splice(last + 1, 0, fresh);
        assigned.set(slug, fresh);
      }
      added.push(slug);
    }
  }
  return added;
}
