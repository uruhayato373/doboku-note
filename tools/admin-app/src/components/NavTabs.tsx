'use client';

import { Suspense } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { ScreenTabs } from '@/components/admin/screen-tabs';
import type { SidebarGroupView } from '@/lib/domains';
import { findActive } from './nav-active';

/** 計画の層の件数（layout が server 側で todoBoard() から数えて渡す）。月間は [時期:] が今月を含むカード数。 */
type TodoLayer = { id: string; label: string; count: number };

type Props = { groups: SidebarGroupView[]; todoLayers: TodoLayer[] };

function Tabs({ groups, todoLayers }: Props) {
  const active = findActive(groups, usePathname() ?? '', useSearchParams());
  if (!active || active.item.tabs.length < 2) return null;
  return (
    // 右上の「文書」ボタン（PageDocLinks）と重ならないよう右を空ける（スマホ幅ではボタンがタブの上の行に来る）
    <ScreenTabs
      className="mb-3 sm:pr-24"
      tabs={active.item.tabs.map((t) => {
        const count = t.match === '/todo' ? todoLayers.find((l) => l.id === (t.query?.f || 'backlog'))?.count : undefined;
        return { href: t.href, label: count === undefined ? t.label : `${t.label} ${count}`, active: t === active.tab };
      })}
    />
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
