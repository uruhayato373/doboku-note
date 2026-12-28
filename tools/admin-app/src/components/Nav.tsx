'use client';

import Link from 'next/link';
import { Suspense, useEffect, useRef } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar';
import type { SidebarGroupView } from '@/lib/domains';
import { findActive } from './nav-active';

/**
 * 左メニュー。並び・名前の正本は config/domains.json の sidebar（ここに直書きしない）、考え方は docs/strategy/09_領域モデル.md。
 * 1 項目に複数の画面があるときは、画面の上のタブ（NavTabs）で切り替える。資格・教材・チャネルの枝は置かない。
 */
function NavGroups({ groups }: { groups: SidebarGroupView[] }) {
  const pathname = usePathname() ?? '';
  const searchParams = useSearchParams();
  // スマホ幅の Sheet は画面を移ったら閉じる（公式 Sidebar は開閉を利用側に任せる）。
  // このメニューは Sheet が開いたときに初めて描かれるので、描いた時点の URL からの変化だけを見る
  const { setOpenMobile } = useSidebar();
  const url = `${pathname}?${searchParams.toString()}`;
  const shownAt = useRef(url);
  useEffect(() => {
    if (shownAt.current === url) return;
    shownAt.current = url;
    setOpenMobile(false);
  }, [url, setOpenMobile]);
  const active = findActive(groups, pathname, searchParams);

  return (
    <>
      {groups.map((group) => (
        <SidebarGroup key={group.id}>
          <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
          <SidebarMenu>
            {group.items.map((item) => (
              <SidebarMenuItem key={item.label}>
                <SidebarMenuButton asChild isActive={item === active?.item}>
                  <Link href={item.tabs[0]?.href ?? '/'}>{item.label}</Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroup>
      ))}
    </>
  );
}

/**
 * 公式 Sidebar の外枠は Suspense の外で描く。中に入れると、遅れて hydrate する間に SidebarProvider の
 * useIsMobile が確定し、サーバー（デスクトップ用の枠）と画面側（スマホ用の Sheet）が食い違う。
 */
export default function Nav({ groups }: { groups: SidebarGroupView[] }) {
  return (
    <Sidebar aria-label="管理画面">
      <SidebarHeader className="max-md:hidden">
        <Link className="px-2.5 text-[15px] font-bold tracking-wide text-sidebar-foreground no-underline hover:no-underline" href="/">
          doboku admin
        </Link>
      </SidebarHeader>
      <SidebarContent>
        <Suspense fallback={null}>
          <NavGroups groups={groups} />
        </Suspense>
      </SidebarContent>
    </Sidebar>
  );
}
