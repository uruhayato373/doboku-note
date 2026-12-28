import Link from 'next/link';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/cn';

export type ScreenTab = { label: string; href: string; active: boolean };
export type ScreenLink = { label: string; href: string };

/** 画面の移動（下線のタブ）。同じ画面の中の絞り込みは FilterBar（丸い札）・FilterSelect を使い、見た目で区別する */
export function ScreenTabs({ tabs, links, className }: { tabs: ScreenTab[]; links?: ScreenLink[]; className?: string }) {
  return (
    <div className={cn('flex flex-wrap items-center justify-between gap-x-3 border-b', className)}>
      {/* 幅が足りないときは折り返す（横スクロールにすると今いるタブが隠れる） */}
      <Tabs className="max-w-full min-w-0">
        <TabsList variant="line" className="h-auto! flex-wrap justify-start">
          {tabs.map((t) => (
            <TabsTrigger key={t.href} href={t.href} active={t.active} className="flex-none">
              {t.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      {links?.length ? (
        <span className="flex flex-wrap gap-3 text-xs">
          {links.map((l) => (
            <Link key={l.href} href={l.href}>
              {l.label}
            </Link>
          ))}
        </span>
      ) : null}
    </div>
  );
}
