import Link from 'next/link';
import type { ReactNode } from 'react';
import { DataTable, FilterBar, FilterChip, StatusBadge, type DataTableColumn, type DataTableRow } from '@/components/admin';
import { Stack } from '@/components/layout';
import { PageHead } from '@/components/ui';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ATTENTION, listViews, type ListView } from '@/lib/list-view';

type C = DataTableColumn;
/** 一覧の列は 5 つまで。増やしたい値は行の詳細（DetailSheet）へ入れる（6 列以上は型検査で止まる） */
export type ListColumns = [C] | [C, C] | [C, C, C] | [C, C, C, C] | [C, C, C, C, C];

/** views＝この行を出す切り替えの id。要対応の行には ATTENTION を入れる */
export type ListRow = DataTableRow & { views: string[] };

/** 一覧の中身。チャネルなどのタブごとに 1 つ作って ListPage へ渡す */
export type ListModel = {
  columns: ListColumns;
  rows: ListRow[];
  views: ListView[];
  /** 要対応を判定できる一覧だけ渡す。checked＝何をいつ確かめたか、problems＝確かめられなかったこと（あれば「要対応なし」と言わない） */
  attention?: { checked: string; problems: string[] };
  /** 絞り込み欄の案内 */
  search: string;
};

/**
 * 「一覧」の型。並びは 見出し → タブ（画面の移動・下線）→ 切り替え（絞り込み・丸い札）→ 表 1 つ で固定する。
 * 最初は要対応だけを出し、無ければ 1 行で済ませる。表はカードに入れず、行の詳細は名前を押して右に開く（DetailSheet）。
 */
export function ListPage({
  title,
  tabs,
  links,
  href,
  view,
  model,
}: {
  title: string;
  tabs: { label: string; href: string; active: boolean }[];
  links?: { label: string; href: string }[];
  /** 切り替えの id → URL */
  href: (view: string) => string;
  view?: string;
  model: ListModel;
}) {
  const { columns, rows, views, attention, search } = model;
  const { shown, current } = listViews(rows, views, Boolean(attention), view);
  const visible: DataTableRow[] = rows
    .filter((r) => current.id === 'all' || r.views.includes(current.id))
    .map(({ id, values, cells }) => ({ id, values, cells }));
  const clear = current.id === ATTENTION && visible.length === 0;

  return (
    <>
      <PageHead title={title} />
      <Stack>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b">
          <Tabs>
            <TabsList variant="line">
              {tabs.map((t) => (
                <TabsTrigger key={t.href} href={t.href} active={t.active}>
                  {t.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          {links?.length ? (
            <span className="flex gap-3 text-xs">
              {links.map((l) => (
                <Link key={l.href} href={l.href}>
                  {l.label}
                </Link>
              ))}
            </span>
          ) : null}
        </div>
        <FilterBar className="mb-0!">
          {shown.map((v) => (
            <FilterChip key={v.id} href={href(v.id)} active={v.id === current.id}>
              {v.label} {v.count}
            </FilterChip>
          ))}
        </FilterBar>
        {attention?.problems.map((p) => <Notice key={p} tone="bad" label="確認できない">{p}</Notice>)}
        {current.note ? <p className="m-0 text-xs text-muted-foreground">{current.note}</p> : null}
        {clear ? (
          attention?.problems.length ? null : <Notice tone="good" label="要対応なし">{attention?.checked}</Notice>
        ) : (
          <DataTable key={current.id} columns={columns} rows={visible} filter={visible.length > 10 ? search : undefined} />
        )}
      </Stack>
    </>
  );
}

function Notice({ tone, label, children }: { tone: 'good' | 'bad'; label: string; children: ReactNode }) {
  return (
    <p className="m-0 flex flex-wrap items-center gap-2 text-sm">
      <StatusBadge tone={tone}>{label}</StatusBadge>
      {children}
    </p>
  );
}
