'use client';

import { Suspense } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { FilterBar, FilterChip } from '@/components/admin/filter-chips';
import type { SidebarGroupView } from '@/lib/domains';
import { findActive } from './nav-active';

/** 計画の層の件数（layout が server 側で todoBoard() から数えて渡す）。月間は [時期:] が今月を含むカード数。 */
type TodoLayer = { id: string; label: string; count: number };

type Props = { groups: SidebarGroupView[]; todoLayers: TodoLayer[] };

function Tabs({ groups, todoLayers }: Props) {
  const active = findActive(groups, usePathname() ?? '', useSearchParams());
  if (!active || active.item.tabs.length < 2) return null;
  return (
    // 右上の「文書」ボタン（PageDocLinks）と重ならないよう右を空ける
    <FilterBar className="pr-24">
      {active.item.tabs.map((t) => {
        const count = t.match === '/todo' ? todoLayers.find((l) => l.id === (t.query?.f || 'backlog'))?.count : undefined;
        return (
          <FilterChip key={t.href} href={t.href} active={t === active.tab}>
            {t.label}
            {count !== undefined ? ` ${count}` : null}
          </FilterChip>
        );
      })}
    </FilterBar>
  );
}

/** 左メニュー 1 項目にまとめた画面のタブ。並びの正本は config/domains.json の sidebar。 */
export default function NavTabs(props: Props) {
  return (
    <Suspense fallback={null}>
      <Tabs {...props} />
    </Suspense>
  );
}
