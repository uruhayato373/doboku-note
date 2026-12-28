import type { ReactNode } from 'react';
import { DataTable, FilterBar, FilterChip, FilterSelect, ScreenTabs, StatusBadge, type DataTableColumn, type DataTableRow, type FilterOption, type ScreenLink, type ScreenTab, type UpTo5 } from '@/components/admin';
import { Stack } from '@/components/layout';
import { PageHead } from '@/components/ui';
import { ATTENTION, listViews, type ListView } from '@/lib/list-view';

/** 一覧の列は 5 つまで。増やしたい値は行の詳細（DetailSheet）へ入れる（6 列以上は型検査で止まる） */
export type ListColumns = UpTo5<DataTableColumn>;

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

type ListProps = {
  /** 切り替えの id → URL */
  href: (view: string) => string;
  view?: string;
  model: ListModel;
  /** 資格・月など選択肢の多い絞り込み。rows は選んだ条件で絞ったものを渡す */
  selects?: { label: string; options: FilterOption[] }[];
};

/**
 * 「一覧」の型。並びは 見出し → タブ（画面の移動・下線）→ 切り替え（絞り込み・丸い札）→ 表 1 つ で固定する。
 * 最初は要対応だけを出し、無ければ 1 行で済ませる。表はカードに入れず、行の詳細は名前を押して右に開く（DetailSheet）。
 */
export function ListPage({ title, sub, tabs, links, ...list }: ListProps & { title: string; sub?: string; tabs?: ScreenTab[]; links?: ScreenLink[] }) {
  return (
    <>
      <PageHead title={title} sub={sub} />
      <Stack>
        {tabs?.length || links?.length ? <ScreenTabs tabs={tabs ?? []} links={links} /> : null}
        <ListView {...list} />
      </Stack>
    </>
  );
}

/** 一覧の切り替えと表。見出しを別に持つ画面（数字やグラフと並ぶ画面）はこれだけを置く */
export function ListView({ href, view, model, selects = [] }: ListProps) {
  const { columns, rows, views, attention, search } = model;
  const { shown, current } = listViews(rows, views, Boolean(attention), view);
  const visible: DataTableRow[] = rows
    .filter((r) => current.id === 'all' || r.views.includes(current.id))
    .map(({ id, values, cells }) => ({ id, values, cells }));
  const clear = current.id === ATTENTION && visible.length === 0;

  return (
    <Stack>
      {shown.length > 1 || selects.length ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {shown.length > 1 ? (
            <FilterBar className="mb-0!">
              {shown.map((v) => (
                <FilterChip key={v.id} href={href(v.id)} active={v.id === current.id}>
                  {v.label} {v.count}
                </FilterChip>
              ))}
            </FilterBar>
          ) : null}
          {selects.map((s) => (
            <FilterSelect key={s.label} {...s} />
          ))}
        </div>
      ) : null}
      {attention?.problems.map((p) => <Notice key={p} tone="bad" label="確認できない">{p}</Notice>)}
      {current.note ? <p className="m-0 text-xs text-muted-foreground">{current.note}</p> : null}
      {clear ? (
        attention?.problems.length ? null : <Notice tone="good" label="要対応なし">{attention?.checked}</Notice>
      ) : (
        <DataTable key={current.id} columns={columns} rows={visible} filter={visible.length > 10 ? search : undefined} />
      )}
    </Stack>
  );
}

/** 状態の札と 1 行の説明 */
export function Notice({ tone, label, children }: { tone: 'good' | 'warn' | 'bad'; label: string; children: ReactNode }) {
  return (
    <p className="m-0 flex flex-wrap items-center gap-2 text-sm">
      <StatusBadge tone={tone}>{label}</StatusBadge>
      {children}
    </p>
  );
}
